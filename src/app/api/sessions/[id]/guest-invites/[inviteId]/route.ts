import { jsonError, requireActor } from "@/lib/auth";
import { revokeGuestInvite } from "@/lib/sessions/session-seat";

type RouteContext = {
  params: Promise<{ id: string; inviteId: string }>;
};

/** DELETE /api/sessions/:id/guest-invites/:inviteId */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId, inviteId } = await context.params;
    const actor = await requireActor({ sessionId });
    await revokeGuestInvite({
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
