import { jsonError, requireAppUser } from "@/lib/auth";
import {
  acceptCollaboratorInvite,
  getCollaboratorInvitePreview,
} from "@/lib/collaborator-invites";

type RouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * GET /api/collaborator-invites/:token — public preview (no auth).
 * POST — accept invite (requireAppUser); email must match.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { token } = await context.params;
    const preview = await getCollaboratorInvitePreview(token);
    if (!preview) {
      return Response.json({ error: "Invite not found" }, { status: 404 });
    }
    return Response.json({
      invite: {
        ...preview,
        expiresAt: preview.expiresAt.toISOString(),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { token } = await context.params;
    const result = await acceptCollaboratorInvite({ token, user });
    return Response.json({
      sessionId: result.sessionId,
      role: result.role,
    });
  } catch (error) {
    return jsonError(error);
  }
}
