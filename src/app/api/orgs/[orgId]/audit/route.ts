import { jsonError, requireAppUser } from "@/lib/auth";
import { listOrgAdminSessionAccess } from "@/lib/sessions/admin-access-log";
import { listOrgAuditEvents, requireOrgAccess } from "@/lib/org/org-admin";

type Ctx = { params: Promise<{ orgId: string }> };

/** GET /api/orgs/:orgId/audit — last 20 (Owner/Admin) */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const { membership } = await requireOrgAccess(user, orgId);
    if (membership.orgRole !== "owner" && membership.orgRole !== "admin") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    const [events, adminAccess] = await Promise.all([
      listOrgAuditEvents(orgId, 20),
      listOrgAdminSessionAccess(orgId),
    ]);
    return Response.json({
      events: events.map((e) => ({
        id: e.id,
        action: e.action,
        actorUserId: e.actorUserId,
        actorName: e.actorName,
        actorEmail: e.actorEmail,
        targetUserId: e.targetUserId,
        payload: e.payload,
        createdAt: e.createdAt?.toISOString() ?? null,
      })),
      adminAccess,
    });
  } catch (error) {
    return jsonError(error);
  }
}
