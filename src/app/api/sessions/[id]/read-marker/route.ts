import { jsonError, requireActor } from "@/lib/auth";
import {
  markSessionRead,
  markSessionUnread,
  readOwnMarker,
} from "@/lib/sessions/read-marker";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** GET /api/sessions/:id/read-marker — this user's cursor, or null when unset. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    const lastReadSeq = await readOwnMarker({
      user: actor.user,
      sessionId,
      guestSessionId: actor.guestSessionId,
    });
    return Response.json({ lastReadSeq });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * POST /api/sessions/:id/read-marker
 * { action: "read" } stores the current max sequence.
 * { action: "unread", sequenceNumber } stores sequenceNumber − 1.
 * Does not append session_events.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      sequenceNumber?: unknown;
    } | null;
    if (body?.action === "read") {
      const lastReadSeq = await markSessionRead({
        user: actor.user,
        sessionId,
        guestSessionId: actor.guestSessionId,
      });
      return Response.json({ lastReadSeq });
    }
    if (body?.action === "unread") {
      const lastReadSeq = await markSessionUnread({
        user: actor.user,
        sessionId,
        sequenceNumber:
          typeof body.sequenceNumber === "number" ? body.sequenceNumber : -1,
        guestSessionId: actor.guestSessionId,
      });
      return Response.json({ lastReadSeq });
    }
    return Response.json(
      { error: "action must be read or unread" },
      { status: 400 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
