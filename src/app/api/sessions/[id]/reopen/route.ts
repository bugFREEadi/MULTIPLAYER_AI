import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { reopenSession } from "@/lib/playbooks";
import { requireSessionPermission } from "@/lib/rbac";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/sessions/:id/reopen
 * Owner and Pilot via session.reopen. Does not include invite, role change, or complete.
 * Does not change session_members.
 */
export async function POST(_request: Request, { params }: Params) {
  try {
    const user = await requireAppUser();
    const { id } = await params;
    const { session } = await requireSessionPermission(
      user,
      id,
      "session.reopen",
      null
    );
    if (!session.orgId) {
      throw new AuthError("Session has no workspace", 400);
    }

    const updated = await reopenSession({
      orgId: session.orgId,
      sessionId: id,
      actorId: user.id,
    });
    return Response.json({ session: updated });
  } catch (error) {
    return jsonError(error);
  }
}
