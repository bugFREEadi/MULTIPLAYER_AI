import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { markSessionCompleted } from "@/lib/playbooks";
import { requireSessionPermission } from "@/lib/rbac";

type Params = { params: Promise<{ id: string }> };

/** POST /api/sessions/:id/complete — mark session completed for playbook extraction. */
export async function POST(_request: Request, { params }: Params) {
  try {
    const user = await requireAppUser();
    const { id } = await params;
    const { session } = await requireSessionPermission(
      user,
      id,
      "session.complete",
      null
    );
    if (!session.orgId) {
      throw new AuthError("Session has no workspace", 400);
    }

    const updated = await markSessionCompleted({
      orgId: session.orgId,
      sessionId: id,
      actorId: user.id,
    });
    return Response.json({ session: updated });
  } catch (error) {
    return jsonError(error);
  }
}
