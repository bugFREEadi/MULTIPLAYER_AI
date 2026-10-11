import { jsonError, requireActor } from "@/lib/auth";
import { revokeCollaboratorInvite } from "@/lib/sessions/session-seat";

type RouteContext = {
  params: Promise<{ id: string; inviteId: string }>;
};

/** DELETE /api/sessions/:id/collaborator-invites/:inviteId */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId, inviteId } = await context.params;
    const actor = await requireActor({ sessionId });
    await revokeCollaboratorInvite({
      user: actor.user,
      sessionId,
      inviteId,
      guestSessionId: actor.guestSessionId,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
