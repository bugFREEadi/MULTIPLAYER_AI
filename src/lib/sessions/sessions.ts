import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessionMembers, sessions, users, orgMemberships } from "@/db/schema";
import { getOrgAgent } from "@/lib/agents";
import { AuthError } from "@/lib/auth-error";
import type { AppUser, ActorContext } from "@/lib/auth";
import { assertOrgBudgetAllowsNewWork } from "@/lib/budget";
import { seedRelatedContextEvent } from "@/lib/context-spine";
import { signalSessionAccess } from "@/lib/realtime";
import { appendSessionEvent } from "@/lib/sessions/events";
import { unreadCountsForUser } from "@/lib/sessions/read-marker";
import { isGuestClerkId } from "@/lib/guest-auth";
import {
  getOrgSessionTemplate,
  seedCustomTemplateStateEvent,
} from "@/lib/org-session-templates";
import { isSessionRole } from "@/lib/rbac";
import {
  assertCanChangeMemberRole,
  getSessionAccess,
  listAccessibleSessions,
} from "@/lib/sessions/session-access";
import { seedTemplateStateEvent } from "@/lib/sessions/session-template-seed";
import {
  isSessionTemplateId,
  SESSION_TEMPLATES,
  templateUsesRelatedContext,
} from "@/lib/sessions/session-templates";
import {
  findOrgMemberByEmail,
  getActiveWorkspace,
  maybeAutoSwitchWorkspaceForSession,
  userIsOrgMember,
} from "@/lib/org/workspace";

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

type CreateSessionBody = {
  title?: unknown;
  session_template?: unknown;
  org_session_template_id?: unknown;
  agent_id?: unknown;
  subject?: unknown;
  general_access?: unknown;
  team_access_role?: unknown;
};

/**
 * Session list for the signed-in actor.
 * Guests see only their magic-link session. Everyone else sees the active
 * workspace plus collaborative memberships outside workspaces they belong to.
 */
export async function listSessionsForActor(actor: ActorContext) {
  if (actor.guestSessionId || isGuestClerkId(actor.user.clerkId)) {
    if (!actor.guestSessionId) {
      return { sessions: [] as unknown[] };
    }
    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, actor.guestSessionId))
      .limit(1);
    if (!session || session.visibility === "internal_only") {
      return { sessions: [] as unknown[] };
    }
    const [guestMember] = await db
      .select({ role: sessionMembers.role })
      .from(sessionMembers)
      .where(
        and(
          eq(sessionMembers.sessionId, session.id),
          eq(sessionMembers.userId, actor.user.id)
        )
      )
      .limit(1);
    return {
      sessions: [
        {
          ...session,
          generalAccess: session.generalAccess,
          access: {
            source: "guest",
            role: guestMember?.role ?? "observer",
            generalAccess: session.generalAccess,
            ownerName: null,
            lastActivity: null,
          },
          unreadCount: 0,
        },
      ],
    };
  }

  const { org } = await getActiveWorkspace(actor.user);
  const orgId = org.id;

  const myOrgs = await db
    .select({ orgId: orgMemberships.orgId })
    .from(orgMemberships)
    .where(eq(orgMemberships.userId, actor.user.id));
  const myOrgIds = new Set(myOrgs.map((o) => o.orgId));

  const memberRows = await db
    .select({
      sessionId: sessionMembers.sessionId,
      role: sessionMembers.role,
      isExternal: sessionMembers.isExternal,
      isGuest: sessionMembers.isGuest,
    })
    .from(sessionMembers)
    .where(eq(sessionMembers.userId, actor.user.id));

  const collabIds: string[] = [];
  if (memberRows.length > 0) {
    const memberSessionIds = memberRows.map((r) => r.sessionId);
    const memberSessions = await db
      .select({ id: sessions.id, orgId: sessions.orgId })
      .from(sessions)
      .where(inArray(sessions.id, memberSessionIds));
    const orgBySession = new Map(
      memberSessions.map((s) => [s.id, s.orgId] as const)
    );
    for (const m of memberRows) {
      if (m.isExternal || m.isGuest) {
        collabIds.push(m.sessionId);
        continue;
      }
      const sOrg = orgBySession.get(m.sessionId);
      if (!sOrg || !myOrgIds.has(sOrg)) {
        collabIds.push(m.sessionId);
      }
    }
  }

  const accessible = await listAccessibleSessions(actor.user.id, orgId);
  const accessById = new Map(accessible.map((row) => [row.id, row]));

  const conditions = [
    accessible.length > 0
      ? inArray(
          sessions.id,
          accessible.map((row) => row.id)
        )
      : eq(sessions.id, "00000000-0000-0000-0000-000000000000"),
  ];
  if (collabIds.length > 0) {
    conditions.push(inArray(sessions.id, collabIds));
  }

  const rows = await db
    .select()
    .from(sessions)
    .where(conditions.length === 1 ? conditions[0] : or(...conditions))
    .orderBy(desc(sessions.createdAt));

  const metaBySession = new Map(
    memberRows.map((m) => [m.sessionId, m] as const)
  );

  const visible = rows.filter((s) => {
    if (s.orgId === orgId) return true;
    const meta = metaBySession.get(s.id);
    if (!meta) return false;
    if (s.visibility === "internal_only" && (meta.isExternal || meta.isGuest)) {
      return false;
    }
    return true;
  });

  const described = visible.map((session) => {
    const known = accessById.get(session.id);
    const member = metaBySession.get(session.id);
    const source =
      known?.source ??
      (member?.isGuest ? "guest" : member ? "member" : "team");
    const role = known?.role ?? member?.role ?? "observer";
    const generalAccess = known?.generalAccess || session.generalAccess;
    return {
      session,
      source,
      role,
      generalAccess,
      explicitMember: known?.explicitMember ?? Boolean(member && !member.isGuest),
      ownerName: known?.ownerName ?? null,
      lastActivity: known?.lastActivity ?? null,
    };
  });

  const unreadCounts = await unreadCountsForUser(
    actor.user.id,
    described
      .filter((row) => row.source === "member")
      .map((row) => row.session.id)
  );

  return {
    sessions: described.map((row) => ({
      ...row.session,
      generalAccess: row.generalAccess,
      access: {
        source: row.source,
        role: row.role,
        generalAccess: row.generalAccess,
        explicitMember: row.explicitMember,
        ownerName: row.ownerName,
        lastActivity: row.lastActivity,
      },
      unreadCount:
        row.source === "member" ? (unreadCounts.get(row.session.id) ?? 0) : 0,
    })),
    workspace: {
      id: org.id,
      name: org.name,
      kind: org.kind,
      defaultSessionVisibility: org.defaultSessionVisibility,
    },
  };
}

/** Create a session in the caller's active workspace and seed its template. */
export async function createWorkspaceSession(
  user: AppUser,
  body: CreateSessionBody | null
) {
  const { org } = await getActiveWorkspace(user);
  const orgId = org.id;

  await assertOrgBudgetAllowsNewWork(orgId);

  let title: string | null = null;
  let sessionTemplate: string | null = null;
  let orgSessionTemplateId: string | null = null;
  let agentId: string | null = null;
  let subject: string | null = null;

  if (body?.title != null) {
    if (typeof body.title !== "string") {
      throw new AuthError("title must be a string", 400);
    }
    title = body.title.trim() || null;
  }
  if (body?.subject != null) {
    if (typeof body.subject !== "string") {
      throw new AuthError("subject must be a string", 400);
    }
    subject = body.subject.trim() || null;
  }
  if (
    body?.org_session_template_id != null &&
    body.org_session_template_id !== ""
  ) {
    if (typeof body.org_session_template_id !== "string") {
      throw new AuthError("org_session_template_id must be a string", 400);
    }
    const custom = await getOrgSessionTemplate(
      orgId,
      body.org_session_template_id
    );
    if (!custom) {
      throw new AuthError(
        "org_session_template_id not found in your workspace",
        400
      );
    }
    orgSessionTemplateId = custom.id;
    if (!title) {
      title = subject || custom.name;
    }
  } else if (body?.session_template != null && body.session_template !== "") {
    if (!isSessionTemplateId(body.session_template)) {
      throw new AuthError(
        "session_template must be a known built-in id or null (use org_session_template_id for custom types)",
        400
      );
    }
    sessionTemplate = body.session_template;
    if (!title) {
      title = subject || SESSION_TEMPLATES[body.session_template].defaultTitle;
    }
  }
  if (body?.agent_id != null && body.agent_id !== "") {
    if (typeof body.agent_id !== "string") {
      throw new AuthError("agent_id must be a string", 400);
    }
    const agent = await getOrgAgent(orgId, body.agent_id);
    if (!agent || agent.status !== "active") {
      throw new AuthError(
        "agent_id must reference an active workspace agent",
        400
      );
    }
    agentId = agent.id;
  }

  const contextSubject =
    subject ||
    title ||
    (sessionTemplate
      ? SESSION_TEMPLATES[sessionTemplate as keyof typeof SESSION_TEMPLATES]
          ?.defaultTitle
      : null);

  let generalAccess =
    org.kind === "personal" ? "private" : org.defaultSessionVisibility;
  if (generalAccess !== "private" && generalAccess !== "team") {
    generalAccess = org.kind === "personal" ? "private" : "team";
  }
  const requestedAccess =
    typeof body?.general_access === "string" ? body.general_access : null;
  if (requestedAccess) {
    if (requestedAccess !== "private" && requestedAccess !== "team") {
      throw new AuthError("general_access must be private or team", 400);
    }
    if (org.kind === "personal" && requestedAccess === "team") {
      throw new AuthError("Personal sessions are always private", 409);
    }
    generalAccess = requestedAccess;
  }
  let teamAccessRole = "observer";
  if (typeof body?.team_access_role === "string") {
    if (
      body.team_access_role !== "observer" &&
      body.team_access_role !== "reviewer"
    ) {
      throw new AuthError(
        "team_access_role must be observer or reviewer",
        400
      );
    }
    teamAccessRole = body.team_access_role;
  }

  const created = await db.transaction(async (tx) => {
    const [session] = await tx
      .insert(sessions)
      .values({
        orgId,
        title: title || contextSubject,
        sessionTemplate,
        orgSessionTemplateId,
        agentId,
        createdBy: user.id,
        controllerUserId: user.id,
        controlMode: "request",
        status: "active",
        visibility: "internal_only",
        generalAccess,
        teamAccessRole,
      })
      .returning();

    await tx.insert(sessionMembers).values({
      sessionId: session.id,
      userId: user.id,
      role: "owner",
    });

    return session;
  });

  if (sessionTemplate && isSessionTemplateId(sessionTemplate)) {
    await seedTemplateStateEvent({
      sessionId: created.id,
      actorId: user.id,
      templateId: sessionTemplate,
    });
    if (templateUsesRelatedContext(sessionTemplate)) {
      await seedRelatedContextEvent({
        sessionId: created.id,
        actorId: user.id,
        orgId,
        templateId: sessionTemplate,
        subject:
          contextSubject || SESSION_TEMPLATES[sessionTemplate].defaultTitle,
      });
    }
  } else if (orgSessionTemplateId) {
    const custom = await getOrgSessionTemplate(orgId, orgSessionTemplateId);
    if (custom) {
      await seedCustomTemplateStateEvent({
        sessionId: created.id,
        actorId: user.id,
        template: custom,
      });
    }
  }

  return created;
}

/**
 * Assigning Owner moves that role off anyone else who holds it.
 * The previous Owner becomes Co-Pilot and can then leave.
 */
async function transferSessionOwner(opts: {
  sessionId: string;
  nextOwnerUserId: string;
  actorId: string;
}) {
  const others = await db
    .select({ userId: sessionMembers.userId })
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, opts.sessionId),
        eq(sessionMembers.role, "owner"),
        ne(sessionMembers.userId, opts.nextOwnerUserId)
      )
    );
  for (const row of others) {
    await db
      .update(sessionMembers)
      .set({ role: "co_pilot" })
      .where(
        and(
          eq(sessionMembers.sessionId, opts.sessionId),
          eq(sessionMembers.userId, row.userId)
        )
      );
    await appendSessionEvent({
      sessionId: opts.sessionId,
      eventType: "role_change",
      actorId: opts.actorId,
      actorType: "human",
      payload: {
        target_user_id: row.userId,
        from_role: "owner",
        to_role: "co_pilot",
        via: "owner_transfer",
      },
    });
    const { onMemberRoleChanged } = await import(
      "@/lib/sessions/session-control"
    );
    await onMemberRoleChanged({
      sessionId: opts.sessionId,
      targetUserId: row.userId,
      newRole: "co_pilot",
    });
  }
}

/**
 * Add a workspace teammate to a session, or change their session role.
 * Search stays inside the session's org.
 */
export async function addOrUpdateSessionMember(opts: {
  user: AppUser;
  sessionId: string;
  email: string;
  clerkId: string;
  userId: string;
  role: string;
}) {
  const { session, access } = await requireSessionAccess(
    opts.user,
    opts.sessionId
  );

  if (!session.orgId) {
    throw new AuthError("Session has no workspace", 400);
  }
  const sessionOrgId = session.orgId;

  if (!opts.email && !opts.clerkId && !opts.userId) {
    throw new AuthError(
      "Provide email (preferred), user_id, or clerk_id to identify the teammate",
      400
    );
  }
  if (!isSessionRole(opts.role)) {
    throw new AuthError(
      "role must be one of owner|pilot|co_pilot|reviewer|observer|auditor",
      400
    );
  }

  let target:
    | { id: string; name: string | null; email: string | null }
    | undefined;

  if (opts.email.length > 0) {
    const member = await findOrgMemberByEmail(sessionOrgId, opts.email);
    if (member) {
      target = { id: member.id, name: member.name, email: member.email };
    }
  }

  if (!target && opts.clerkId) {
    const [byClerk] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
      })
      .from(users)
      .innerJoin(
        orgMemberships,
        and(
          eq(orgMemberships.userId, users.id),
          eq(orgMemberships.orgId, sessionOrgId)
        )
      )
      .where(eq(users.clerkId, opts.clerkId))
      .limit(1);
    target = byClerk;
  }

  if (!target && opts.userId) {
    const inOrg = await userIsOrgMember(sessionOrgId, opts.userId);
    if (inOrg) {
      const [byId] = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
        })
        .from(users)
        .where(eq(users.id, opts.userId))
        .limit(1);
      target = byId;
    }
  }

  if (!target) {
    if (opts.email) {
      const [anywhere] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${opts.email}`)
        .limit(1);
      if (anywhere) {
        const inOrg = await userIsOrgMember(sessionOrgId, anywhere.id);
        if (!inOrg) {
          throw new AuthError(
            "That user exists but is not in this workspace — invite them to the Team organization first",
            404
          );
        }
      }
    }
    throw new AuthError(
      "User not found in this workspace — they must sign in at least once and belong to this Team organization",
      404
    );
  }

  const [existing] = await db
    .select()
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, opts.sessionId),
        eq(sessionMembers.userId, target.id)
      )
    )
    .limit(1);

  if (existing) {
    assertCanChangeMemberRole(access, opts.role, existing.role);
    if (opts.role === "owner" && existing.role !== "owner") {
      await transferSessionOwner({
        sessionId: opts.sessionId,
        nextOwnerUserId: target.id,
        actorId: opts.user.id,
      });
    }
    await db
      .update(sessionMembers)
      .set({ role: opts.role })
      .where(
        and(
          eq(sessionMembers.sessionId, opts.sessionId),
          eq(sessionMembers.userId, target.id)
        )
      );
    await signalSessionAccess(opts.sessionId);
    const { onMemberRoleChanged } = await import("@/lib/sessions/session-control");
    await onMemberRoleChanged({
      sessionId: opts.sessionId,
      targetUserId: target.id,
      newRole: opts.role,
    });
    if (existing.role !== opts.role) {
      await appendSessionEvent({
        sessionId: opts.sessionId,
        eventType: "role_change",
        actorId: opts.user.id,
        actorType: "human",
        payload: {
          target_user_id: target.id,
          target_email: target.email,
          from_role: existing.role,
          to_role: opts.role,
        },
      });
    }
  } else {
    assertCanChangeMemberRole(access, opts.role, null);
    if (opts.role === "owner") {
      await transferSessionOwner({
        sessionId: opts.sessionId,
        nextOwnerUserId: target.id,
        actorId: opts.user.id,
      });
    }
    await db.insert(sessionMembers).values({
      sessionId: opts.sessionId,
      userId: target.id,
      role: opts.role,
    });
  }

  const members = await listSessionMembers(opts.sessionId);
  const member = members.find((m) => m.userId === target.id) ?? null;
  return { member, members, created: !existing };
}
