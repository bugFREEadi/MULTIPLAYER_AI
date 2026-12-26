import { jsonError, requireActor } from "@/lib/auth";
import { readRedeemedGuestInvite } from "@/lib/guest-auth";
import {
  createRedisSubscriber,
  readSessionAccessGeneration,
  sessionChannel,
} from "@/lib/realtime";
import type { LiveSessionEventPayload } from "@/lib/realtime-types";
import { getSessionAccess } from "@/lib/sessions/session-access";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Backstop only. Access mutations increment a Redis generation and publish
 * `access_changed` after the DB commit, and this stream re-reads access
 * before delivering anything further. If that signal is lost, the next
 * heartbeat is the worst case: 10s. A check also runs once after `ready`.
 */
const HEARTBEAT_MS = 10_000;
/** Events held while an access read is in flight. Past this, reconnect. */
const QUEUE_CAP = 500;
/** A stuck access read must not pin memory or a socket. */
const ACCESS_READ_TIMEOUT_MS = 5_000;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

type LiveNotice = {
  type?: string;
  session_id?: string;
  target_user_id?: string;
  reason?: string;
  org_name?: string | null;
  generation?: number;
};

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("timeout"));
    }, ms);
    work.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function parseNotice(message: string): LiveNotice | null {
  try {
    return JSON.parse(message) as LiveNotice;
  } catch {
    return null;
  }
}

function errorStream(error: string) {
  const body = `event: error\ndata: ${JSON.stringify({ error })}\n\n`;
  return new Response(body, { headers: SSE_HEADERS });
}

/**
 * GET /api/sessions/:id/live
 * SSE live channel backed by Redis pub/sub on `session:{id}`.
 * The message handler is attached before subscribe, so a publish cannot
 * land in the gap where Redis has no backlog and nobody is listening.
 * `ready` is the first event, and only after a fresh access read.
 * A later access signal holds the queue and re-reads before the next event.
 */
export async function GET(request: Request, context: RouteContext) {
  const subscriber = createRedisSubscriber();
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    subscriber.removeAllListeners("message");
    const finish = () => {
      subscriber.disconnect();
    };
    if (subscriber.status === "ready") {
      void subscriber.unsubscribe().catch(() => {}).finally(finish);
      return;
    }
    finish();
  };

  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    await requireSessionAccess(actor.user, sessionId, actor.guestSessionId);

    const { touchLastSeen } = await import("@/lib/sessions/session-control");
    await touchLastSeen(sessionId, actor.user.id);

    const channel = sessionChannel(sessionId);
    const queue: string[] = [];
    let overflow = false;
    let accept: ((message: string) => void) | null = null;
    const pushQueue = (message: string) => {
      if (queue.length >= QUEUE_CAP) {
        overflow = true;
        return false;
      }
      queue.push(message);
      return true;
    };

    subscriber.on("message", (incoming, message) => {
      if (incoming !== channel) return;
      if (accept) {
        accept(message);
        return;
      }
      pushQueue(message);
    });

    if (request.signal.aborted) {
      cleanup();
      return new Response(null, { status: 499 });
    }
    const abortBeforeStart = () => cleanup();
    request.signal.addEventListener("abort", abortBeforeStart);

    await subscriber.connect();
    await subscriber.subscribe(channel);

    const genBefore = await withTimeout(
      readSessionAccessGeneration(sessionId),
      ACCESS_READ_TIMEOUT_MS
    );
    let access = await withTimeout(
      getSessionAccess(actor.user, sessionId, actor.guestSessionId),
      ACCESS_READ_TIMEOUT_MS
    );
    let verifiedGen = await withTimeout(
      readSessionAccessGeneration(sessionId),
      ACCESS_READ_TIMEOUT_MS
    );
    // The commit may have landed during the read. Read once more so the
    // snapshot matches the generation we are about to trust.
    if (verifiedGen !== genBefore) {
      access = await withTimeout(
        getSessionAccess(actor.user, sessionId, actor.guestSessionId),
        ACCESS_READ_TIMEOUT_MS
      );
      const genAfter = await withTimeout(
        readSessionAccessGeneration(sessionId),
        ACCESS_READ_TIMEOUT_MS
      );
      if (genAfter !== verifiedGen) {
        cleanup();
        return errorStream("access_read_timeout");
      }
      verifiedGen = genAfter;
    }

    let guestExpiresAtMs: number | null = null;
    let guestBlocked = false;
    if (actor.guestSessionId) {
      const invite = await withTimeout(
        readRedeemedGuestInvite({
          userId: actor.user.id,
          clerkId: actor.user.clerkId,
          sessionId,
        }),
        ACCESS_READ_TIMEOUT_MS
      );
      if (!invite.ok) guestBlocked = true;
      else guestExpiresAtMs = invite.expiresAt.getTime();
    }

    if (overflow) {
      cleanup();
      return errorStream("access_queue_overflow");
    }

    const encoder = new TextEncoder();
    let closed = false;
    let revoked = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    let forceRead = false;
    let pumpRunning = false;
    /** setTimeout cannot schedule past 2^31-1 ms (~24.8 days). */
    const MAX_TIMER_MS = 2_147_483_647;
    let clearExpiryTimer = () => {};

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        request.signal.removeEventListener("abort", abortBeforeStart);
        const send = (event: string, data: unknown) => {
          if (closed) return;
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        if (request.signal.aborted || overflow) {
          if (overflow) send("error", { error: "access_queue_overflow" });
          closed = true;
          cleanup();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
          return;
        }

        let orgName = access.orgName;
        let expiryTimerInner: ReturnType<typeof setTimeout> | null = null;
        let armedExpiryMs = 0;
        const clearExpiry = () => {
          if (expiryTimerInner) clearTimeout(expiryTimerInner);
          expiryTimerInner = null;
          armedExpiryMs = 0;
        };
        clearExpiryTimer = clearExpiry;

        const abort = () => {
          if (closed) return;
          closed = true;
          accept = null;
          if (heartbeat) clearInterval(heartbeat);
          clearExpiry();
          request.signal.removeEventListener("abort", abort);
          cleanup();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        };

        const fail = (error: string) => {
          if (closed || revoked) return;
          send("error", { error });
          abort();
        };

        const revoke = (revokedOrgName: string | null, reason: string) => {
          if (closed || revoked) return;
          revoked = true;
          queue.length = 0;
          send("access_revoked", {
            reason,
            session_id: sessionId,
            org_name: revokedOrgName,
          });
          abort();
        };

        const readGuestInvite = () =>
          withTimeout(
            readRedeemedGuestInvite({
              userId: actor.user.id,
              clerkId: actor.user.clerkId,
              sessionId,
            }),
            ACCESS_READ_TIMEOUT_MS
          );

        /**
         * Close at the invite's expires_at instead of waiting for the next
         * heartbeat. A wait longer than setTimeout allows is chained. The
         * callback re-reads the row so an extended invite stays open.
         */
        const armExpiry = (expiresAtMs: number) => {
          if (closed || revoked) return;
          if (expiryTimerInner && armedExpiryMs === expiresAtMs) return;
          if (expiryTimerInner) clearTimeout(expiryTimerInner);
          expiryTimerInner = null;
          armedExpiryMs = expiresAtMs;
          const delay = expiresAtMs - Date.now();
          if (delay <= 0) {
            revoke(orgName, "guest_expired");
            return;
          }
          expiryTimerInner = setTimeout(() => {
            expiryTimerInner = null;
            if (closed || revoked) return;
            const target = armedExpiryMs;
            if (Date.now() + 50 < target) {
              armedExpiryMs = 0;
              armExpiry(target);
              return;
            }
            void (async () => {
              try {
                const invite = await readGuestInvite();
                if (closed || revoked) return;
                if (!invite.ok || invite.expiresAt.getTime() <= Date.now()) {
                  revoke(orgName, "guest_expired");
                  return;
                }
                armedExpiryMs = 0;
                armExpiry(invite.expiresAt.getTime());
              } catch {
                fail("access_read_timeout");
              }
            })();
          }, Math.min(delay, MAX_TIMER_MS));
        };

        const targetsViewer = (notice: LiveNotice) =>
          !notice.target_user_id || notice.target_user_id === actor.user.id;

        const deliver = (message: string) => {
          const notice = parseNotice(message);
          if (!notice) {
            console.error("[live] bad redis payload");
            return;
          }
          if (notice.type === "access_changed") return;
          if (notice.type === "access_revoked") {
            if (!targetsViewer(notice)) return;
            revoke(notice.org_name ?? null, notice.reason ?? "removed_from_org");
            return;
          }
          send("session_event", notice as LiveSessionEventPayload);
        };

        /**
         * Hold delivery across the await. Messages that arrive mid-read stay
         * in `queue` and are not part of `batch`. If the generation moved,
         * or the batch contains a signal, re-read this viewer before any
         * further event. A failed read or a queue past the cap closes the
         * stream so the client reconnects and re-syncs.
         */
        const pump = async () => {
          if (pumpRunning || closed || revoked) return;
          pumpRunning = true;
          try {
            let spins = 0;
            while (!closed && !revoked && (queue.length > 0 || forceRead)) {
              const readNow = forceRead;
              forceRead = false;
              const batch = queue.splice(0, queue.length);
              const gen = await withTimeout(
                readSessionAccessGeneration(sessionId),
                ACCESS_READ_TIMEOUT_MS
              );
              const signalAt = batch.findIndex((message) => {
                const notice = parseNotice(message);
                if (!notice) return false;
                if (notice.type === "access_changed") return true;
                return notice.type === "access_revoked" && targetsViewer(notice);
              });
              const genChanged = gen !== verifiedGen;
              if (genChanged || readNow || signalAt !== -1) {
                const current = await withTimeout(
                  getSessionAccess(actor.user, sessionId, actor.guestSessionId),
                  ACCESS_READ_TIMEOUT_MS
                );
                orgName = current.orgName;
                if (!current.canView) {
                  queue.length = 0;
                  revoke(orgName, "removed_from_org");
                  return;
                }
                const genAfter = await withTimeout(
                  readSessionAccessGeneration(sessionId),
                  ACCESS_READ_TIMEOUT_MS
                );
                if (genAfter !== gen) {
                  spins += 1;
                  if (spins > 3) {
                    fail("access_read_timeout");
                    return;
                  }
                  if (batch.length + queue.length > QUEUE_CAP) {
                    fail("access_queue_overflow");
                    return;
                  }
                  queue.unshift(...batch);
                  continue;
                }
                spins = 0;
                verifiedGen = genAfter;
                try {
                  await touchLastSeen(sessionId, actor.user.id);
                } catch (error) {
                  console.error("[live] last-seen update failed", error);
                }
              }
              if (actor.guestSessionId) {
                const invite = await readGuestInvite();
                if (!invite.ok) {
                  queue.length = 0;
                  revoke(orgName, "guest_expired");
                  return;
                }
                armExpiry(invite.expiresAt.getTime());
              }
              const stopAt = signalAt === -1 ? batch.length : signalAt;
              // Generation matched, so this prefix was published before the
              // signal. Anything after the signal waits for the re-read above.
              for (let i = 0; i < stopAt; i += 1) {
                if (closed || revoked) return;
                deliver(batch[i]);
              }
              if (signalAt !== -1) {
                if (closed || revoked) return;
                deliver(batch[signalAt]);
                if (revoked || closed) return;
                for (let i = signalAt + 1; i < batch.length; i += 1) {
                  if (closed || revoked) return;
                  deliver(batch[i]);
                }
              }
            }
          } catch {
            fail("access_read_timeout");
          } finally {
            pumpRunning = false;
            if (!closed && !revoked && (queue.length > 0 || forceRead)) {
              void pump();
            }
          }
        };

        if (!access.canView || guestBlocked) {
          revoke(
            access.orgName,
            guestBlocked ? "guest_expired" : "removed_from_org"
          );
          return;
        }

        // First byte the client treats as "live".
        send("ready", { session_id: sessionId, channel });

        accept = (message) => {
          if (closed || revoked) return;
          if (!pushQueue(message)) {
            fail("access_queue_overflow");
            return;
          }
          void pump();
        };

        if (guestExpiresAtMs != null) armExpiry(guestExpiresAtMs);
        forceRead = true;
        void pump();
        heartbeat = setInterval(() => {
          send("ping", { t: Date.now() });
          forceRead = true;
          void pump();
        }, HEARTBEAT_MS);

        request.signal.addEventListener("abort", abort);
      },
      cancel() {
        closed = true;
        accept = null;
        if (heartbeat) clearInterval(heartbeat);
        clearExpiryTimer();
        cleanup();
      },
    });

    return new Response(stream, { headers: SSE_HEADERS });
  } catch (error) {
    cleanup();
    if (error instanceof Error && error.message === "timeout") {
      return errorStream("access_read_timeout");
    }
    return jsonError(error);
  }
}
