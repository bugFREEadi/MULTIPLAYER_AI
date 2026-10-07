import { jsonError, requireAppUser } from "@/lib/auth";
import { revokeOrgInvite } from "@/lib/org/org-admin";

type Ctx = { params: Promise<{ orgId: string; inviteId: string }> };

/** DELETE /api/orgs/:orgId/invites/:inviteId */
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId, inviteId } = await ctx.params;
    await revokeOrgInvite({ actor: user, orgId, inviteId });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
