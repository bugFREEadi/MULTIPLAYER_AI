import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orgs } from "@/db/schema";
import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { renameOrganization, requireOrgAccess } from "@/lib/org/org-admin";
import { isPersonalOrg } from "@/lib/org/workspace";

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
        defaultSessionVisibility: org.defaultSessionVisibility,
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
      defaultSessionVisibility?: unknown;
    } | null;
    if (!body) {
      return Response.json({ error: "JSON body required" }, { status: 400 });
    }

    let orgName: string | null = null;
    let orgKind: string | null = null;
    let orgIdOut = orgId;
    let defaultSessionVisibility: string | null = null;

    if (typeof body.name === "string") {
      const org = await renameOrganization({
        actor: user,
        orgId,
        name: body.name,
      });
      orgName = org.name;
      orgKind = org.kind;
      orgIdOut = org.id;
    }

    if (body.defaultSessionVisibility != null) {
      const next = body.defaultSessionVisibility;
      if (next !== "private" && next !== "team") {
        return Response.json(
          { error: "defaultSessionVisibility must be private or team" },
          { status: 400 }
        );
      }
      const { org, membership } = await requireOrgAccess(user, orgId);
      if (isPersonalOrg(org)) {
        throw new AuthError("Personal workspaces have no session default", 409);
      }
      if (membership.orgRole !== "owner" && membership.orgRole !== "admin") {
        throw new AuthError("Only a Team Owner or Admin can change this", 403);
      }
      await db
        .update(orgs)
        .set({ defaultSessionVisibility: next })
        .where(eq(orgs.id, orgId));
      defaultSessionVisibility = next;
      orgName = org.name;
      orgKind = org.kind;
    }

    if (!orgName) {
      return Response.json(
        { error: "name or defaultSessionVisibility is required" },
        { status: 400 }
      );
    }

    return Response.json({
      org: {
        id: orgIdOut,
        name: orgName,
        kind: orgKind,
        defaultSessionVisibility,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
