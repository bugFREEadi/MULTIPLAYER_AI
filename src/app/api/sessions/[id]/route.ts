import { jsonError, requireActor } from "@/lib/auth";
import { shouldShowFirstSessionHint } from "@/lib/first-session-hint";
import { permissionsForRole } from "@/lib/rbac";
import { canManageShare } from "@/lib/session-access";
import { listSessionMembers, requireSessionAccess } from "@/lib/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const actor = await requireActor({ sessionId: id });
    const { session, membership, access } = await requireSessionAccess(
      actor.user,
      id,
      actor.guestSessionId
    );
    const members = await listSessionMembers(id);

    const showFirstSessionHint = await shouldShowFirstSessionHint({
      user: actor.user,
      sessionOrgId: session.orgId,
      isGuestActor: Boolean(actor.guestSessionId),
      isGuestMembership: Boolean(membership.isGuest),
      isExternalMembership: Boolean(membership.isExternal),
    });

    return Response.json({
      session,
      membership: {
        role: membership.role,
        isGuest: membership.isGuest,
        guestOrgName: membership.guestOrgName,
        userId: membership.userId,
      },
      permissions: permissionsForRole(membership.role, {
        isGuest: membership.isGuest || Boolean(actor.guestSessionId),
      }),
      members,
      actorKind: actor.guestSessionId ? "guest" : "member",
      showFirstSessionHint,
      access: {
        source: access.source,
        role: access.role,
        teamRole: access.teamRole,
        generalAccess: session.generalAccess,
        teamAccessRole: session.teamAccessRole,
        orgName: access.orgName,
        orgKind: access.orgKind,
        canManageShare: canManageShare(access),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
