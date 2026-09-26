import { jsonError, requireAppUser } from "@/lib/auth";
import { renameOrganization, requireOrgAccess } from "@/lib/org-admin";
import { isPersonalOrg } from "@/lib/workspace";

type Ctx = { params: Promise<{ orgId: string }> };

/** GET /api/orgs/:orgId — active org summary for settings. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const { org, membership } = await requireOrgAccess(user, orgId);
    return Response.json({
      org: {
        id: org.id,
        name: org.name,
        kind: org.kind,
        createdAt: org.createdAt?.toISOString() ?? null,
      },
      membership: { orgRole: membership.orgRole },
      personal: isPersonalOrg(org),
    });
  } catch (error) {
    return jsonError(error);
  }
}

/** PATCH /api/orgs/:orgId — rename (Owner, Admin). */
export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
    } | null;
    if (!body || typeof body.name !== "string") {
      return Response.json({ error: "name is required" }, { status: 400 });
    }
    const org = await renameOrganization({
      actor: user,
      orgId,
      name: body.name,
    });
    return Response.json({
      org: { id: org.id, name: org.name, kind: org.kind },
    });
  } catch (error) {
    return jsonError(error);
  }
}
