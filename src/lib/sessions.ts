import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessionMembers, sessions, users, orgMemberships } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import type { AppUser, ActorContext } from "@/lib/auth";
import { getSessionAccess } from "@/lib/session-access";
import { maybeAutoSwitchWorkspaceForSession } from "@/lib/workspace";

export type SessionRow = typeof sessions.$inferSelect;
export type MembershipRow = typeof sessionMembers.$inferSelect;

export type SessionMemberPublic = {
  userId: string;
  role: string;
  name: string | null;
  email: string | null;
  isGuest: boolean | null;
  isExternal: boolean | null;
  guestOrgName: string | null;
  orgRole: string | null;
};

/**
 * One choke point for session access.
 * Explicit session members keep their role. Team Owners/Admins can view every
 * team session as Observer. Team-visible sessions grant team_access_role.
 * Guests stay on the magic-link path. Personal sessions are invite-only.
 */
export async function requireSessionAccess(
  user: AppUser,
  sessionId: string,
  guestSessionId?: string | null
) {
  const access = await getSessionAccess(user, sessionId, guestSessionId);

  if (!access.session || access.notFound) {
    throw new AuthError("Session not found", 404);
  }

  if (!access.canView || !access.membership) {
    if (access.requestAccess) {
      throw new AuthError("This session is private.", 403, {
        code: "request_access",
        details: {
          reason: "request_access",
          orgName: access.orgName,
        },
      });
    }
    const guest = Boolean(guestSessionId);
    if (guest || access.explicit?.isGuest || access.explicit?.isExternal) {
      throw new AuthError(
        "Forbidden: internal_only sessions are not visible to guests",
        403
      );
    }
    throw new AuthError("Session not found", 404);
  }

  if (
    access.source !== "guest" &&
    !access.membership.isGuest &&
    !access.membership.isExternal &&
    access.session.orgId &&
    access.teamRole
  ) {
    await maybeAutoSwitchWorkspaceForSession({
      user,
      sessionOrgId: access.session.orgId,
      isGuest: false,
      isExternal: false,
    });
  }

  return { session: access.session, membership: access.membership, access };
}

/**
 * SSE heartbeat probe. One primary-key lookup on session_members
 * (session_id, user_id). Removal deletes that row, so a miss means access is gone.
 * Immediate kicks still go through access_revoked; this is only the fallback.
 */
export async function sessionMemberStillPresent(
  sessionId: string,
  userId: string
): Promise<boolean> {
  const [row] = await db
    .select({ userId: sessionMembers.userId })
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.userId, userId)
      )
    )
    .limit(1);
  return Boolean(row);
}

export async function requireActorSessionAccess(
  actor: ActorContext,
  sessionId: string
) {
  return requireSessionAccess(userOrActor(actor), sessionId, actor.guestSessionId);
}

function userOrActor(actor: ActorContext | AppUser): AppUser {
  return "user" in actor && actor.user ? actor.user : (actor as AppUser);
}

export async function listSessionMembers(
  sessionId: string
): Promise<SessionMemberPublic[]> {
  const [meta] = await db
    .select({ orgId: sessions.orgId })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  const rows = await db
    .select({
      userId: sessionMembers.userId,
      role: sessionMembers.role,
      isGuest: sessionMembers.isGuest,
      isExternal: sessionMembers.isExternal,
      guestOrgName: sessionMembers.guestOrgName,
      name: users.name,
      email: users.email,
      orgRole: orgMemberships.orgRole,
    })
    .from(sessionMembers)
    .innerJoin(users, eq(users.id, sessionMembers.userId))
    .leftJoin(
      orgMemberships,
      meta?.orgId
        ? and(
            eq(orgMemberships.userId, sessionMembers.userId),
            eq(orgMemberships.orgId, meta.orgId)
          )
        : sql`false`
    )
    .where(eq(sessionMembers.sessionId, sessionId));

  return rows.map((row) => ({
    userId: row.userId,
    role: row.role,
    name: row.name,
    email: row.email,
    isGuest: row.isGuest,
    isExternal: row.isExternal,
    guestOrgName: row.guestOrgName,
    orgRole: row.orgRole ?? null,
  }));
}
