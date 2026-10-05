import { jsonError, requireAppUser } from "@/lib/auth";
import { removeOrgMember } from "@/lib/org/org-admin";

type Ctx = { params: Promise<{ orgId: string }> };

/** POST /api/orgs/:orgId/leave */
export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const result = await removeOrgMember({
      actor: user,
      orgId,
      targetUserId: user.id,
      reason: "member_left",
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return jsonError(error);
  }
}
