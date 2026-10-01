import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { getOrgMembership } from "@/lib/workspace";
import { db } from "@/db";
import {
  orgs,
  sessionAccessRequests,
  sessionMembers,
  sessions,
  users,
} from "@/db/schema";
import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { appendSessionEvent } from "@/lib/events";
import { assertGuestSessionScope, isGuestClerkId } from "@/lib/guest-auth";
import { roleHasCapability } from "@/lib/permissions";
import {
  maybeAutoSwitchWorkspaceForSession,
} from "@/lib/workspace";
import type { MembershipRow, SessionRow } from "@/lib/sessions";

export type AccessSource = "member" | "team_admin" | "team" | "guest" | null;

export type SessionAccess = {
  canView: boolean;
  role: string | null;
  source: AccessSource;
  teamRole: string | null;
  session: SessionRow | null;
  membership: MembershipRow | null;
  /** Real session_members row, when one exists. */
  explicit: MembershipRow | null;
  requestAccess: boolean;
  notFound: boolean;
  orgName: string | null;
  orgKind: string | null;
};

export type AccessibleSession = {
  id: string;
  source: "member" | "team_admin" | "team";
  role: string;
  generalAccess: string;
  teamAccessRole: string;
  explicitMember: boolean;
  ownerName: string | null;
  ownerUserId: string | null;
  lastActivity: string | null;
};

const DENY_COOLDOWN_MS = 30 * 60 * 1000;

function emptyAccess(partial: Partial<SessionAccess> = {}): SessionAccess {
  return {
    canView: false,
    role: null,
    source: null,
    teamRole: null,
    session: null,
    membership: null,
    explicit: null,
    requestAccess: false,
    notFound: false,
    orgName: null,
    orgKind: null,
    ...partial,
  };
}

function syntheticMembership(
  sessionId: string,
  userId: string,
  role: string
): MembershipRow {
  return {
    sessionId,
    userId,
    role,
    isGuest: false,
    isExternal: false,
    guestOrgName: null,
    lastSeenAt: null,
    lastActiveAt: null,
  };
}

function normalizeTeamRole(role: string | null | undefined): "observer" | "reviewer" {
  return role === "reviewer" ? "reviewer" : "observer";
}

export function isTeamAdminRole(role: string | null | undefined) {
  return role === "owner" || role === "admin";
}

/**
 * Effective access for signed-in user U on session S.
 * Highest wins: explicit member, then Team Owner/Admin, then team-wide role.
 */
export async function getSessionAccess(
  user: AppUser,
  sessionId: string,
  guestSessionId?: string | null
): Promise<SessionAccess> {
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!session) {
    return emptyAccess({ notFound: true });
  }

  const [org] = session.orgId
    ? await db
        .select({
          id: orgs.id,
          name: orgs.name,
          kind: orgs.kind,
        })
        .from(orgs)
        .where(eq(orgs.id, session.orgId))
        .limit(1)
    : [undefined];

  const guest = isGuestClerkId(user.clerkId) || Boolean(guestSessionId);
  if (guest) {
    if (guestSessionId) {
      try {
        assertGuestSessionScope(guestSessionId, sessionId);
      } catch {
        return emptyAccess({ session, notFound: true, orgName: org?.name ?? null });
      }
    }
    if (session.visibility === "internal_only") {
      return emptyAccess({
        session,
        orgName: org?.name ?? null,
        orgKind: org?.kind ?? null,
      });
    }
  }

  const [explicit] = await db
    .select()
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.userId, user.id)
      )
    )
    .limit(1);

  if (explicit) {
    if (
      (explicit.isGuest || guest) &&
      session.visibility === "internal_only"
    ) {
      return emptyAccess({
        session,
        explicit,
        orgName: org?.name ?? null,
        orgKind: org?.kind ?? null,
      });
    }
    if (explicit.isExternal && session.visibility === "internal_only") {
      return emptyAccess({
        session,
        explicit,
        orgName: org?.name ?? null,
        orgKind: org?.kind ?? null,
      });
    }
    const source: AccessSource = explicit.isGuest || guest ? "guest" : "member";
    return emptyAccess({
      canView: true,
      role: explicit.role,
      source,
      session,
      membership: explicit,
      explicit,
      orgName: org?.name ?? null,
      orgKind: org?.kind ?? null,
      teamRole: await teamRoleOf(session.orgId, user.id),
    });
  }

  if (guest) {
    return emptyAccess({
      session,
      orgName: org?.name ?? null,
      orgKind: org?.kind ?? null,
    });
  }

  if (!session.orgId || !org || org.kind !== "team") {
    return emptyAccess({
      session,
      notFound: true,
      orgName: org?.name ?? null,
      orgKind: org?.kind ?? null,
    });
  }

  const teamRole = await teamRoleOf(session.orgId, user.id);
  if (!teamRole) {
    return emptyAccess({
      session,
      notFound: true,
      orgName: org.name,
      orgKind: org.kind,
    });
  }

  if (isTeamAdminRole(teamRole)) {
    const role = "observer";
    return emptyAccess({
      canView: true,
      role,
      source: "team_admin",
      teamRole,
      session,
      membership: syntheticMembership(session.id, user.id, role),
      orgName: org.name,
      orgKind: org.kind,
    });
  }

  if (session.generalAccess === "team") {
    const role = normalizeTeamRole(session.teamAccessRole);
    return emptyAccess({
      canView: true,
      role,
      source: "team",
      teamRole,
      session,
      membership: syntheticMembership(session.id, user.id, role),
      orgName: org.name,
      orgKind: org.kind,
    });
  }

  return emptyAccess({
    session,
    requestAccess: true,
    teamRole,
    orgName: org.name,
    orgKind: org.kind,
  });
}

async function teamRoleOf(orgId: string | null, userId: string) {
  if (!orgId) return null;
  const row = await getOrgMembership(orgId, userId);
  return row?.orgRole ?? null;
}

/**
 * SQL form of the same rules, scoped to one workspace.
 * Explicit session members, Team Owners/Admins (every session), and
 * team-visible sessions for ordinary members.
 */
export async function listAccessibleSessions(
  userId: string,
  workspaceId: string
): Promise<AccessibleSession[]> {
  const result = await db.execute(sql`
    SELECT
      s.id,
      CASE
        WHEN sm.user_id IS NOT NULL
          AND COALESCE(sm.is_guest, false) = false
          THEN 'member'
        WHEN o.kind = 'team' AND om.org_role IN ('owner', 'admin')
          THEN 'team_admin'
        WHEN o.kind = 'team' AND s.general_access = 'team' AND om.user_id IS NOT NULL
          THEN 'team'
      END AS source,
      CASE
        WHEN sm.user_id IS NOT NULL
          AND COALESCE(sm.is_guest, false) = false
          THEN sm.role
        WHEN o.kind = 'team' AND om.org_role IN ('owner', 'admin')
          THEN 'observer'
        WHEN o.kind = 'team' AND s.general_access = 'team' AND om.user_id IS NOT NULL
          THEN s.team_access_role
      END AS role,
      s.general_access,
      s.team_access_role,
      (sm.user_id IS NOT NULL AND COALESCE(sm.is_guest, false) = false) AS explicit_member,
      owner_user.name AS owner_name,
      owner_user.id AS owner_user_id,
      (
        SELECT max(e.created_at)
        FROM session_events e
        WHERE e.session_id = s.id
      ) AS last_activity
    FROM sessions s
    JOIN orgs o ON o.id = s.org_id
    LEFT JOIN session_members sm
      ON sm.session_id = s.id AND sm.user_id = ${userId}
      AND COALESCE(sm.is_guest, false) = false
    LEFT JOIN org_memberships om
      ON om.org_id = s.org_id AND om.user_id = ${userId}
    LEFT JOIN LATERAL (
      SELECT u.id, u.name
      FROM session_members sm2
      JOIN users u ON u.id = sm2.user_id
      WHERE sm2.session_id = s.id AND sm2.role = 'owner'
      LIMIT 1
    ) owner_user ON true
    WHERE s.org_id = ${workspaceId}
      AND NOT (
        COALESCE(sm.is_external, false) = true
        AND s.visibility = 'internal_only'
        AND NOT (o.kind = 'team' AND om.org_role IN ('owner', 'admin'))
        AND NOT (o.kind = 'team' AND s.general_access = 'team' AND om.user_id IS NOT NULL)
      )
      AND (
        sm.user_id IS NOT NULL
        OR (o.kind = 'team' AND om.org_role IN ('owner', 'admin'))
        OR (o.kind = 'team' AND s.general_access = 'team' AND om.user_id IS NOT NULL)
      )
    ORDER BY s.created_at DESC
  `);

  const rows = (
    Array.isArray(result) ? result : (result as { rows: unknown[] }).rows
  ) as Array<{
    id: string;
    source: "member" | "team_admin" | "team";
    role: string;
    general_access: string;
    team_access_role: string;
    explicit_member: boolean;
    owner_name: string | null;
    owner_user_id: string | null;
    last_activity: Date | string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    source: row.source,
    role: row.role,
    generalAccess: row.general_access,
    teamAccessRole: row.team_access_role,
    explicitMember: Boolean(row.explicit_member),
    ownerName: row.owner_name,
    ownerUserId: row.owner_user_id,
    lastActivity: row.last_activity
      ? new Date(row.last_activity).toISOString()
      : null,
  }));
}

export function canManageShare(access: SessionAccess) {
  if (!access.canView || !access.role) return false;
  if (
    access.source === "member" &&
    access.role &&
    roleHasCapability(access.role, "members.invite")
  ) {
    return true;
  }
  return isTeamAdminRole(access.teamRole) && access.orgKind === "team";
}

export function assertCanChangeMemberRole(
  access: SessionAccess,
  nextRole: string,
  targetCurrentRole: string | null
) {
  if (!canManageShare(access)) {
    throw new AuthError("Forbidden", 403);
  }
  const sessionOwner = access.source === "member" && access.role === "owner";
  if (!sessionOwner) {
    if (nextRole === "owner") {
      throw new AuthError("Only the session Owner can assign Owner", 403);
    }
    if (targetCurrentRole === "owner") {
      throw new AuthError("The session Owner can't be changed here", 403);
    }
  }
}

export function assertCanChangeGeneralAccess(access: SessionAccess) {
  const sessionOwner = access.source === "member" && access.role === "owner";
  const teamAdmin =
    isTeamAdminRole(access.teamRole) && access.orgKind === "team";
  if (!sessionOwner && !teamAdmin) {
    throw new AuthError("Forbidden", 403);
  }
  if (access.orgKind === "personal") {
    throw new AuthError("Personal sessions are always private", 409);
  }
}

export async function publishAccessChange(opts: {
  sessionId: string;
  actorId: string;
  generalAccess: string;
  teamAccessRole: string;
}) {
  await appendSessionEvent({
    sessionId: opts.sessionId,
    eventType: "session_access_changed",
    actorId: opts.actorId,
    actorType: "human",
    payload: {
      general_access: opts.generalAccess,
      team_access_role: opts.teamAccessRole,
    },
  });
}

const JOIN_ROLES = new Set([
  "pilot",
  "co_pilot",
  "reviewer",
  "observer",
  "auditor",
]);
const REQUEST_ROLES = new Set(["reviewer", "co_pilot", "pilot"]);

export function assertJoinRole(role: string) {
  if (!JOIN_ROLES.has(role)) {
    throw new AuthError(
      "Join as pilot, co_pilot, reviewer, observer, or auditor",
      400
    );
  }
}

export function assertRequestRole(role: string) {
  if (!REQUEST_ROLES.has(role)) {
    throw new AuthError("Request reviewer, co_pilot, or pilot", 400);
  }
}

export async function createAccessRequest(opts: {
  sessionId: string;
  userId: string;
  requestedRole: string;
}) {
  const [pending] = await db
    .select()
    .from(sessionAccessRequests)
    .where(
      and(
        eq(sessionAccessRequests.sessionId, opts.sessionId),
        eq(sessionAccessRequests.userId, opts.userId),
        eq(sessionAccessRequests.status, "pending")
      )
    )
    .limit(1);
  if (pending) {
    return pending;
  }

  const [denied] = await db
    .select()
    .from(sessionAccessRequests)
    .where(
      and(
        eq(sessionAccessRequests.sessionId, opts.sessionId),
        eq(sessionAccessRequests.userId, opts.userId),
        eq(sessionAccessRequests.status, "denied")
      )
    )
    .orderBy(desc(sessionAccessRequests.resolvedAt))
    .limit(1);
  if (
    denied?.resolvedAt &&
    Date.now() - denied.resolvedAt.getTime() < DENY_COOLDOWN_MS
  ) {
    throw new AuthError("Access was denied. Try again in 30 minutes.", 429, {
      code: "access_denied_cooldown",
    });
  }

  const [row] = await db
    .insert(sessionAccessRequests)
    .values({
      sessionId: opts.sessionId,
      userId: opts.userId,
      requestedRole: opts.requestedRole,
      status: "pending",
    })
    .returning();

  await appendSessionEvent({
    sessionId: opts.sessionId,
    eventType: "access_requested",
    actorId: opts.userId,
    actorType: "human",
    payload: {
      user_id: opts.userId,
      requested_role: opts.requestedRole,
      request_id: row.id,
    },
  });
  return row;
}

export async function listPendingAccessRequests(sessionId: string) {
  return db
    .select({
      id: sessionAccessRequests.id,
      userId: sessionAccessRequests.userId,
      requestedRole: sessionAccessRequests.requestedRole,
      status: sessionAccessRequests.status,
      createdAt: sessionAccessRequests.createdAt,
      name: users.name,
      email: users.email,
    })
    .from(sessionAccessRequests)
    .innerJoin(users, eq(users.id, sessionAccessRequests.userId))
    .where(
      and(
        eq(sessionAccessRequests.sessionId, sessionId),
        eq(sessionAccessRequests.status, "pending")
      )
    );
}
