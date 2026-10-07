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
 * GET /api/sessions/:id/live
 * SSE live channel backed by Redis pub/sub on `session:{id}`.
 * Clients must fetch GET /events history first, then open this stream (late-join).
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    await requireSessionAccess(actor.user, sessionId, actor.guestSessionId);

    const { touchLastSeen } = await import("@/lib/sessions/session-control");
    await touchLastSeen(sessionId, actor.user.id);

    const channel = sessionChannel(sessionId);
    const subscriber = createRedisSubscriber();
    await subscriber.connect();
    await subscriber.subscribe(channel);

    const encoder = new TextEncoder();
    let closed = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (event: string, data: unknown) => {
          if (closed) return;
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        send("ready", { session_id: sessionId, channel });

        let abortFn: (() => void) | null = null;

        const onMessage = (ch: string, message: string) => {
          if (ch !== channel || closed) return;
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
              send("access_revoked", {
                reason: parsed.reason ?? "removed_from_org",
                session_id: parsed.session_id ?? sessionId,
                org_name: parsed.org_name ?? null,
              });
              abortFn?.();
              return;
            }
            send("session_event", parsed as LiveSessionEventPayload);
          } catch (error) {
            console.error("[live] bad redis payload", error);
          }
        };

        subscriber.on("message", onMessage);

        const abort = () => {
          if (closed) return;
          closed = true;
          if (heartbeat) clearInterval(heartbeat);
          subscriber.off("message", onMessage);
          void subscriber.unsubscribe(channel).finally(() => {
            subscriber.disconnect();
          });
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        };
        abortFn = abort;

        heartbeat = setInterval(() => {
          send("ping", { t: Date.now() });
          void (async () => {
            try {
              // Fallback only. access_revoked is the fast path.
              // Re-read effective access so implicit viewers and team
              // removals are caught without a members row.
              const access = await getSessionAccess(
                actor.user,
                sessionId,
                actor.guestSessionId
              );
              if (!access.canView) {
                throw new Error("access gone");
              }
              await touchLastSeen(sessionId, actor.user.id);
            } catch {
              let orgName: string | null = null;
              try {
                const { db } = await import("@/db");
                const { eq } = await import("drizzle-orm");
                const { orgs, sessions } = await import("@/db/schema");
                const [row] = await db
                  .select({ name: orgs.name })
                  .from(sessions)
                  .innerJoin(orgs, eq(orgs.id, sessions.orgId))
                  .where(eq(sessions.id, sessionId))
                  .limit(1);
                orgName = row?.name ?? null;
              } catch {
                /* best-effort */
              }
              send("access_revoked", {
                reason: "removed_from_org",
                session_id: sessionId,
                org_name: orgName,
              });
              abort();
            }
          })();
        }, 15000);

        request.signal.addEventListener("abort", abort);
      },
      cancel() {
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        void subscriber.unsubscribe(channel).finally(() => {
          subscriber.disconnect();
        });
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
    return jsonError(error);
  }
}
