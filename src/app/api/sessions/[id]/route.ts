import { jsonError, requireActor } from "@/lib/auth";
import { shouldShowFirstSessionHint } from "@/lib/first-session-hint";
import { permissionsForRole } from "@/lib/rbac";
import {
  devViewDay,
  maybeRecordTeamAdminView,
} from "@/lib/sessions/admin-access-log";
import { canManageShare } from "@/lib/sessions/session-access";
import { getLastReadSeq } from "@/lib/sessions/read-marker";
import { listSessionMembers, requireSessionAccess } from "@/lib/sessions/sessions";
import { db } from "@/db";
import { orgs } from "@/db/schema";
import { eq } from "drizzle-orm";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const actor = await requireActor({ sessionId: id });
    const { session, membership, access } = await requireSessionAccess(
      actor.user,
      id,
      actor.guestSessionId
    );
    await maybeRecordTeamAdminView(access, actor.user, devViewDay(request));
    const members = await listSessionMembers(id);
    const [org] = session.orgId
      ? await db
          .select({ id: orgs.id, name: orgs.name, kind: orgs.kind })
          .from(orgs)
          .where(eq(orgs.id, session.orgId))
          .limit(1)
      : [undefined];

    const showFirstSessionHint = await shouldShowFirstSessionHint({
      user: actor.user,
      sessionOrgId: session.orgId,
      isGuestActor: Boolean(actor.guestSessionId),
      isGuestMembership: Boolean(membership.isGuest),
      isExternalMembership: Boolean(membership.isExternal),
    });
    const readMarker =
      access.source === "member" && access.explicit && !access.explicit.isGuest
        ? { lastReadSeq: await getLastReadSeq(id, actor.user.id) }
        : null;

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
      workspace: org
        ? { id: org.id, name: org.name, kind: org.kind }
        : null,
      actorKind: actor.guestSessionId ? "guest" : "member",
      showFirstSessionHint,
      readMarker,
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
