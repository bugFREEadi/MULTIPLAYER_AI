import { jsonError, requireActor } from "@/lib/auth";
import { leaveSession } from "@/lib/sessions/session-seat";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** POST /api/sessions/:id/leave — drop your own seat. */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    await leaveSession({
      user: actor.user,
      sessionId,
      guestSessionId: actor.guestSessionId,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
