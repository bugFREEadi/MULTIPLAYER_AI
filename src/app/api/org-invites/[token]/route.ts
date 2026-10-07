import { jsonError, requireAppUser } from "@/lib/auth";
import {
  acceptOrgInvite,
  getOrgInvitePreview,
} from "@/lib/org/org-invites";

type RouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * GET /api/org-invites/:token — public preview (no auth).
 * POST — accept invite (requireAppUser); sets users.org_id.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { token } = await context.params;
    const preview = await getOrgInvitePreview(token);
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
    const result = await acceptOrgInvite({ token, user });
    return Response.json({
      orgId: result.orgId,
      orgName: result.orgName,
      alreadyAccepted: Boolean(result.alreadyAccepted),
    });
  } catch (error) {
    return jsonError(error);
  }
}
