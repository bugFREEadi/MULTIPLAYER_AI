import { jsonError, requireAppUser } from "@/lib/auth";
import {
  changeOrgMemberRole,
  getMemberRemovalImpact,
  removeOrgMember,
} from "@/lib/org/org-admin";
import type { OrgRole } from "@/lib/org/workspace";

type Ctx = { params: Promise<{ orgId: string; userId: string }> };

/** GET /api/orgs/:orgId/members/:userId/impact — removal confirm counts */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId, userId } = await ctx.params;
    // Access check via impact after verifying membership through remove preview
    const { requireOrgAccess } = await import("@/lib/org/org-admin");
    await requireOrgAccess(user, orgId);
    const impact = await getMemberRemovalImpact({ orgId, userId });
    return Response.json({ impact });
  } catch (error) {
    return jsonError(error);
  }
}

/** PATCH /api/orgs/:orgId/members/:userId — change org role */
export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId, userId } = await ctx.params;
    const body = (await request.json().catch(() => null)) as {
      orgRole?: unknown;
    } | null;
    if (
      !body ||
      (body.orgRole !== "admin" && body.orgRole !== "member")
    ) {
      return Response.json(
        { error: "orgRole must be admin or member" },
        { status: 400 }
      );
    }
    const membership = await changeOrgMemberRole({
      actor: user,
      orgId,
      targetUserId: userId,
      orgRole: body.orgRole as OrgRole,
    });
    return Response.json({ membership });
  } catch (error) {
    return jsonError(error);
  }
}

/** DELETE /api/orgs/:orgId/members/:userId — remove member */
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId, userId } = await ctx.params;
    const result = await removeOrgMember({
      actor: user,
      orgId,
      targetUserId: userId,
      reason: "member_removed",
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return jsonError(error);
  }
}
