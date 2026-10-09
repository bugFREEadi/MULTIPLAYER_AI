import { jsonError, requireActor } from "@/lib/auth";
import {
  createRedisSubscriber,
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
 * Worst case for a revocation that nobody publishes (a role downgrade):
 * the next heartbeat. 10s. Org removal publishes `access_revoked` and the
 * stream closes on that message, so it does not wait for this timer.
 * A check also runs once immediately after `ready`.
 */
const HEARTBEAT_MS = 10_000;

type RedisMessage = { channel: string; message: string };

/**
 * GET /api/sessions/:id/live
 * SSE live channel backed by Redis pub/sub on `session:{id}`.
 * The message handler is attached before subscribe, so a publish cannot
 * land in the gap where Redis has no backlog and nobody is listening.
 * `ready` is the first event, and only after a fresh access read.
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
    const queued: RedisMessage[] = [];
    let accept: ((channel: string, message: string) => void) | null = null;
    subscriber.on("message", (incoming, message) => {
      if (accept) accept(incoming, message);
      else queued.push({ channel: incoming, message });
    });

    if (request.signal.aborted) {
      cleanup();
      return new Response(null, { status: 499 });
    }
    const abortBeforeStart = () => cleanup();
    request.signal.addEventListener("abort", abortBeforeStart);

    await subscriber.connect();
    await subscriber.subscribe(channel);

    const access = await getSessionAccess(
      actor.user,
      sessionId,
      actor.guestSessionId
    );

    const encoder = new TextEncoder();
    let closed = false;
    let revoked = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        request.signal.removeEventListener("abort", abortBeforeStart);
        if (request.signal.aborted) {
          closed = true;
          cleanup();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
          return;
        }

        const send = (event: string, data: unknown) => {
          if (closed) return;
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        const abort = () => {
          if (closed) return;
          closed = true;
          accept = null;
          if (heartbeat) clearInterval(heartbeat);
          request.signal.removeEventListener("abort", abort);
          cleanup();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        };

        const revoke = (orgName: string | null, reason: string) => {
          if (closed || revoked) return;
          revoked = true;
          send("access_revoked", {
            reason,
            session_id: sessionId,
            org_name: orgName,
          });
          abort();
        };

        if (!access.canView) {
          revoke(access.orgName, "removed_from_org");
          return;
        }

        // First byte the client treats as "live". Anything queued while we
        // were reading access is delivered after this, in publish order.
        send("ready", { session_id: sessionId, channel });

        const onMessage = (incoming: string, message: string) => {
          if (incoming !== channel || closed || revoked) return;
          try {
            const parsed = JSON.parse(message) as {
              type?: string;
              session_id?: string;
              target_user_id?: string;
              reason?: string;
              org_name?: string | null;
            } & Partial<LiveSessionEventPayload>;
            if (parsed.type === "access_revoked") {
              if (
                parsed.target_user_id &&
                parsed.target_user_id !== actor.user.id
              ) {
                return;
              }
              revoke(
                parsed.org_name ?? null,
                parsed.reason ?? "removed_from_org"
              );
              return;
            }
            send("session_event", parsed as LiveSessionEventPayload);
          } catch (error) {
            console.error("[live] bad redis payload", error);
          }
        };

        accept = onMessage;
        const pending = queued.splice(0, queued.length);
        for (const item of pending) onMessage(item.channel, item.message);
        if (closed) return;

        const recheck = async () => {
          if (closed || revoked) return;
          try {
            const current = await getSessionAccess(
              actor.user,
              sessionId,
              actor.guestSessionId
            );
            if (!current.canView) {
              revoke(current.orgName, "removed_from_org");
              return;
            }
            await touchLastSeen(sessionId, actor.user.id);
          } catch {
            revoke(null, "removed_from_org");
          }
        };

        void recheck();
        heartbeat = setInterval(() => {
          send("ping", { t: Date.now() });
          void recheck();
        }, HEARTBEAT_MS);

        request.signal.addEventListener("abort", abort);
      },
      cancel() {
        closed = true;
        accept = null;
        if (heartbeat) clearInterval(heartbeat);
        cleanup();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    cleanup();
    return jsonError(error);
  }
}
