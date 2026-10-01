import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { sessionMembers, sessions, users } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import type { AppUser, ActorContext } from "@/lib/auth";
import {
  assertGuestSessionScope,
  isGuestClerkId,
} from "@/lib/guest-auth";
import {
  maybeAutoSwitchWorkspaceForSession,
  userIsOrgMember,
} from "@/lib/workspace";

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
};

/**
 * Membership is the access grant. Guests are additionally constrained to:
 * - the single session on their magic-link cookie
 * - client_facing visibility only (internal_only never accessible)
 *
 * Org teammates must also be a member of the session's Team/Personal workspace
 * (org_memberships). External collaborators and guests keep session-only access.
 * Opening a session in another of the user's workspaces auto-switches active_org_id.
 */
export async function requireSessionAccess(
  user: AppUser,
  sessionId: string,
  guestSessionId?: string | null
) {
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!session) {
    throw new AuthError("Session not found", 404);
  }

  const guest = isGuestClerkId(user.clerkId) || Boolean(guestSessionId);
  if (guest) {
    if (guestSessionId) {
      assertGuestSessionScope(guestSessionId, sessionId);
    }
    if (session.visibility === "internal_only") {
      throw new AuthError(
        "Forbidden: internal_only sessions are not visible to guests",
        403
      );
    }
  }

  const [membership] = await db
    .select()
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.userId, user.id)
      )
    )
    .limit(1);

  if (!membership) {
    const who = guest
      ? "this guest identity"
      : "your account";
    throw new AuthError(
      `Forbidden: ${who} is not a member of this session — ask an owner/pilot to invite you, or open a session you belong to`,
      403
    );
  }

  if (membership.isGuest && session.visibility === "internal_only") {
    throw new AuthError(
      "Forbidden: internal_only sessions are not visible to guests",
      403
    );
  }

  if (membership.isExternal && session.visibility === "internal_only") {
    throw new AuthError(
      "Forbidden: internal_only sessions are not visible to external collaborators",
      403
    );
  }

  // Org teammates auto-switch to the session's workspace when they belong to it.
  // External / guest / legacy session-only members keep membership-only access
  // (no org_membership required — mirrors prior collaborator behavior).
  if (
    !guest &&
    !membership.isGuest &&
    !membership.isExternal &&
    session.orgId
  ) {
    const inOrg = await userIsOrgMember(session.orgId, user.id);
    if (inOrg) {
      await maybeAutoSwitchWorkspaceForSession({
        user,
        sessionOrgId: session.orgId,
        isGuest: false,
        isExternal: false,
      });
    }
  }

  return { session, membership };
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
  const rows = await db
    .select({
      userId: sessionMembers.userId,
      role: sessionMembers.role,
      isGuest: sessionMembers.isGuest,
      isExternal: sessionMembers.isExternal,
      guestOrgName: sessionMembers.guestOrgName,
      name: users.name,
      email: users.email,
    })
    .from(sessionMembers)
    .innerJoin(users, eq(users.id, sessionMembers.userId))
    .where(eq(sessionMembers.sessionId, sessionId));

  return rows.map((row) => ({
    userId: row.userId,
    role: row.role,
    name: row.name,
    email: row.email,
    isGuest: row.isGuest,
    isExternal: row.isExternal,
    guestOrgName: row.guestOrgName,
  }));
}
