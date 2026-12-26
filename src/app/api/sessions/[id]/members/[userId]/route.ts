import { jsonError, requireActor } from "@/lib/auth";
import { removeSessionMember } from "@/lib/sessions/session-seat";

type RouteContext = {
  params: Promise<{ id: string; userId: string }>;
};

/** DELETE /api/sessions/:id/members/:userId — remove someone else's seat. */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId, userId } = await context.params;
    const actor = await requireActor({ sessionId });
    const members = await removeSessionMember({
      user: actor.user,
      sessionId,
      targetUserId: userId,
      guestSessionId: actor.guestSessionId,
    });
    return Response.json({ members });
  } catch (error) {
    return jsonError(error);
  }
}
