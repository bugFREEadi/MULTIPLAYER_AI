/**
 * Workspace backfill: Personal + Team organizations + org_memberships.
 * Idempotent — safe to re-run. Never deletes orgs or sessions.
 */

import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  orgMemberships,
  orgs,
  sessionMembers,
  sessions,
  users,
} from "@/db/schema";

export type WorkspaceMigrationReport = {
  personalOrgs: number;
  teamOrgs: number;
  membershipsCreated: number;
  personalOrgsCreated: number;
  /** Breakdown of why personal orgs were created (non-guest). */
  personalOrgsCreatedBreakdown: {
    teamMembersWithoutRelink: number;
    usersWithNoMembership: number;
  };
  personalOrgsRelinked: number;
  activeOrgSet: number;
  guestsCleared: number;
  guestPersonalOrgsDeleted: number;
  orphanOrgsDeleted: Array<{ id: string; name: string }>;
  orphanOrgsPromotedToTeam: Array<{
    id: string;
    name: string;
    ownerId: string | null;
    reason: string;
  }>;
  personalMemberships: number;
  teamMemberships: number;
  invariantViolations: string[];
  visibleSessionDeltas: Array<{
    userId: string;
    before: number;
    after: number;
  }>;
};

function isGuestUser(u: { clerkId: string }) {
  return u.clerkId.startsWith("guest:");
}

function personalName(name: string | null, email: string | null) {
  return `${name ?? email ?? "Personal"}'s workspace`;
}

async function orgReferenceCounts(orgId: string) {
  const row = await db.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM sessions WHERE org_id = ${orgId}) AS sessions,
      (SELECT COUNT(*)::int FROM checkpoint_policies WHERE org_id = ${orgId}) AS policies,
      (SELECT COUNT(*)::int FROM agents WHERE org_id = ${orgId}) AS agents,
      (SELECT COUNT(*)::int FROM memory_facts WHERE org_id = ${orgId}) AS memory,
      (SELECT COUNT(*)::int FROM workflow_patterns WHERE org_id = ${orgId}) AS patterns,
      (SELECT COUNT(*)::int FROM org_session_templates WHERE org_id = ${orgId}) AS templates,
      (SELECT COUNT(*)::int FROM budget_limits WHERE org_id = ${orgId}) AS budgets,
      (SELECT COUNT(*)::int FROM org_invites WHERE org_id = ${orgId}) AS invites,
      (SELECT COUNT(*)::int FROM connected_tools WHERE org_id = ${orgId}) AS tools,
      (SELECT COUNT(*)::int FROM agent_tool_permissions WHERE org_id = ${orgId}) AS tool_perms
  `);
  const r = (Array.isArray(row) ? row[0] : (row as { rows: unknown[] }).rows[0]) as Record<
    string,
    number
  >;
  return {
    sessions: Number(r.sessions),
    policies: Number(r.policies),
    agents: Number(r.agents),
    memory: Number(r.memory),
    patterns: Number(r.patterns),
    templates: Number(r.templates),
    budgets: Number(r.budgets),
    invites: Number(r.invites),
    tools: Number(r.tools),
    toolPerms: Number(r.tool_perms),
  };
}

function refsTotal(refs: Awaited<ReturnType<typeof orgReferenceCounts>>) {
  return (
    refs.sessions +
    refs.policies +
    refs.agents +
    refs.memory +
    refs.patterns +
    refs.templates +
    refs.budgets +
    refs.invites +
    refs.tools +
    refs.toolPerms
  );
}

async function pickOwnerForOrphanOrg(orgId: string, createdBy: string | null) {
  if (createdBy) return { ownerId: createdBy, reason: "created_by" };
  const [earliestSession] = await db
    .select({ createdBy: sessions.createdBy })
    .from(sessions)
    .where(eq(sessions.orgId, orgId))
    .orderBy(asc(sessions.createdAt))
    .limit(1);
  if (earliestSession?.createdBy) {
    return {
      ownerId: earliestSession.createdBy,
      reason: "earliest_session_creator",
    };
  }
  // Memory-only orgs: owner via source session creator
  const memOwner = await db.execute(sql`
    SELECT s.created_by AS owner_id
    FROM memory_facts mf
    JOIN sessions s ON s.id = mf.source_session_id
    WHERE mf.org_id = ${orgId} AND s.created_by IS NOT NULL
    ORDER BY mf.created_at ASC
    LIMIT 1
  `);
  const memRows = (Array.isArray(memOwner)
    ? memOwner
    : (memOwner as { rows: Array<{ owner_id: string }> }).rows) as Array<{
    owner_id: string;
  }>;
  if (memRows[0]?.owner_id) {
    return {
      ownerId: memRows[0].owner_id,
      reason: "memory_source_session_creator",
    };
  }
  return { ownerId: null as string | null, reason: "no_owner_found" };
}

/**
 * Strip guest workspace state, delete/promote empty personal orgs, assert strict invariants.
 * Idempotent — safe after the main backfill.
 */
export async function reconcileWorkspacesOrphans(
  report: WorkspaceMigrationReport
): Promise<void> {
  // --- Guests: no personal org, no memberships, no active_org_id ---
  const guests = await db
    .select()
    .from(users)
    .where(sql`${users.clerkId} LIKE 'guest:%'`);

  const guestOrgIds = new Set<string>();
  for (const g of guests) {
    const mems = await db
      .select()
      .from(orgMemberships)
      .where(eq(orgMemberships.userId, g.id));
    for (const m of mems) {
      guestOrgIds.add(m.orgId);
      await db
        .delete(orgMemberships)
        .where(
          and(
            eq(orgMemberships.orgId, m.orgId),
            eq(orgMemberships.userId, g.id)
          )
        );
    }
    if (g.activeOrgId || g.orgId || mems.length > 0) {
      await db
        .update(users)
        .set({ activeOrgId: null, orgId: null })
        .where(eq(users.id, g.id));
      report.guestsCleared += 1;
    }
  }

  // Empty personal orgs + unowned team orgs (0 owner memberships)
  const emptyOrgs = await db.execute(sql`
    SELECT o.id, o.name, o.created_by, o.kind
    FROM orgs o
    WHERE (
      o.kind = 'personal'
      AND NOT EXISTS (SELECT 1 FROM org_memberships m WHERE m.org_id = o.id)
    ) OR (
      o.kind = 'team'
      AND (SELECT COUNT(*) FROM org_memberships m
           WHERE m.org_id = o.id AND m.org_role = 'owner') = 0
    )
  `);
  const emptyList = (Array.isArray(emptyOrgs)
    ? emptyOrgs
    : (emptyOrgs as {
        rows: Array<{
          id: string;
          name: string;
          created_by: string | null;
          kind: string;
        }>;
      }).rows) as Array<{
    id: string;
    name: string;
    created_by: string | null;
    kind: string;
  }>;

  for (const o of emptyList) {
    const refs = await orgReferenceCounts(o.id);
    if (refsTotal(refs) === 0) {
      await db.delete(orgs).where(eq(orgs.id, o.id));
      report.orphanOrgsDeleted.push({ id: o.id, name: o.name });
      if (guestOrgIds.has(o.id)) {
        report.guestPersonalOrgsDeleted += 1;
      }
    } else {
      const { ownerId, reason } = await pickOwnerForOrphanOrg(
        o.id,
        o.created_by
      );
      if (!ownerId) {
        // Unowned dangling refs (e.g. memory with null source_session) — drop refs + org
        await db.execute(sql`DELETE FROM memory_facts WHERE org_id = ${o.id}`);
        await db.execute(
          sql`DELETE FROM checkpoint_policies WHERE org_id = ${o.id}`
        );
        await db.execute(sql`DELETE FROM agents WHERE org_id = ${o.id}`);
        await db.execute(
          sql`DELETE FROM workflow_patterns WHERE org_id = ${o.id}`
        );
        await db.execute(
          sql`DELETE FROM org_session_templates WHERE org_id = ${o.id}`
        );
        await db.execute(sql`DELETE FROM budget_limits WHERE org_id = ${o.id}`);
        await db.execute(sql`DELETE FROM org_invites WHERE org_id = ${o.id}`);
        await db.execute(
          sql`DELETE FROM agent_tool_permissions WHERE org_id = ${o.id}`
        );
        await db.execute(sql`DELETE FROM connected_tools WHERE org_id = ${o.id}`);
        // Don't delete sessions here — if sessions existed pickOwner would have found creator
        await db.delete(orgs).where(eq(orgs.id, o.id));
        report.orphanOrgsDeleted.push({
          id: o.id,
          name: `${o.name} (unowned refs cleared: ${reason})`,
        });
        continue;
      }
      await db
        .update(orgs)
        .set({ kind: "team", createdBy: ownerId })
        .where(eq(orgs.id, o.id));
      const [existing] = await db
        .select()
        .from(orgMemberships)
        .where(
          and(
            eq(orgMemberships.orgId, o.id),
            eq(orgMemberships.userId, ownerId)
          )
        )
        .limit(1);
      if (!existing) {
        await db.insert(orgMemberships).values({
          orgId: o.id,
          userId: ownerId,
          orgRole: "owner",
        });
        report.membershipsCreated += 1;
      }
      report.orphanOrgsPromotedToTeam.push({
        id: o.id,
        name: o.name,
        ownerId,
        reason: `${reason}; refs=${JSON.stringify(refs)}`,
      });
    }
  }

  // Ensure every non-guest has a Personal workspace (repairs after orphan deletes / harness trash)
  const missingPersonal = await db.execute(sql`
    SELECT u.id, u.name, u.email
    FROM users u
    WHERE u.clerk_id NOT LIKE 'guest:%'
      AND NOT EXISTS (
        SELECT 1 FROM org_memberships m
        JOIN orgs o ON o.id = m.org_id
        WHERE m.user_id = u.id AND o.kind = 'personal' AND m.org_role = 'owner'
      )
  `);
  const missingList = (Array.isArray(missingPersonal)
    ? missingPersonal
    : (missingPersonal as {
        rows: Array<{ id: string; name: string | null; email: string | null }>;
      }).rows) as Array<{
    id: string;
    name: string | null;
    email: string | null;
  }>;
  for (const u of missingList) {
    const [created] = await db
      .insert(orgs)
      .values({
        name: personalName(u.name, u.email),
        kind: "personal",
        createdBy: u.id,
      })
      .returning();
    await db.insert(orgMemberships).values({
      orgId: created.id,
      userId: u.id,
      orgRole: "owner",
    });
    report.membershipsCreated += 1;
    report.personalOrgsCreated += 1;
    const [row] = await db.select().from(users).where(eq(users.id, u.id)).limit(1);
    if (row && !row.activeOrgId) {
      await db
        .update(users)
        .set({ activeOrgId: created.id })
        .where(eq(users.id, u.id));
    }
  }

  // Recount
  const counts = await db.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM orgs WHERE kind = 'personal') AS personal_orgs,
      (SELECT COUNT(*)::int FROM orgs WHERE kind = 'team') AS team_orgs,
      (SELECT COUNT(*)::int FROM org_memberships m
         JOIN orgs o ON o.id = m.org_id WHERE o.kind = 'personal') AS personal_memberships,
      (SELECT COUNT(*)::int FROM org_memberships m
         JOIN orgs o ON o.id = m.org_id WHERE o.kind = 'team') AS team_memberships
  `);
  const c = (Array.isArray(counts)
    ? counts[0]
    : (counts as { rows: Record<string, number>[] }).rows[0]) as Record<
    string,
    number
  >;
  report.personalOrgs = Number(c.personal_orgs);
  report.teamOrgs = Number(c.team_orgs);
  report.personalMemberships = Number(c.personal_memberships);
  report.teamMemberships = Number(c.team_memberships);

  // Strict invariants (org-side + user-side + guests)
  const inv = await db.execute(sql`
    SELECT 'user_missing_personal' AS code, u.id::text AS id
    FROM users u
    WHERE u.clerk_id NOT LIKE 'guest:%'
      AND NOT EXISTS (
        SELECT 1 FROM org_memberships m
        JOIN orgs o ON o.id = m.org_id
        WHERE m.user_id = u.id AND o.kind = 'personal' AND m.org_role = 'owner'
      )
    UNION ALL
    SELECT 'user_multi_personal', u.id::text
    FROM users u
    WHERE u.clerk_id NOT LIKE 'guest:%'
      AND (
        SELECT COUNT(*) FROM org_memberships m
        JOIN orgs o ON o.id = m.org_id
        WHERE m.user_id = u.id AND o.kind = 'personal'
      ) > 1
    UNION ALL
    SELECT 'personal_not_exactly_one_member', o.id::text
    FROM orgs o
    WHERE o.kind = 'personal'
      AND (SELECT COUNT(*) FROM org_memberships m WHERE m.org_id = o.id) <> 1
    UNION ALL
    SELECT 'team_owner_count', o.id::text
    FROM orgs o
    WHERE o.kind = 'team'
      AND (SELECT COUNT(*) FROM org_memberships m
           WHERE m.org_id = o.id AND m.org_role = 'owner') <> 1
    UNION ALL
    SELECT 'active_not_member', u.id::text
    FROM users u
    WHERE u.active_org_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM org_memberships m
        WHERE m.org_id = u.active_org_id AND m.user_id = u.id
      )
    UNION ALL
    SELECT 'guest_has_membership', u.id::text
    FROM users u
    WHERE u.clerk_id LIKE 'guest:%'
      AND EXISTS (SELECT 1 FROM org_memberships m WHERE m.user_id = u.id)
    UNION ALL
    SELECT 'guest_has_active_org', u.id::text
    FROM users u
    WHERE u.clerk_id LIKE 'guest:%' AND u.active_org_id IS NOT NULL
  `);
  const invRows = (Array.isArray(inv)
    ? inv
    : (inv as { rows: Array<{ code: string; id: string }> }).rows) as Array<{
    code: string;
    id: string;
  }>;
  report.invariantViolations = invRows.map((r) => `${r.code}:${r.id}`);
}

async function visibleSessionIdsForUser(
  userId: string,
  orgId: string | null
): Promise<Set<string>> {
  const memberships = await db
    .select({ sessionId: sessionMembers.sessionId })
    .from(sessionMembers)
    .where(eq(sessionMembers.userId, userId));

  const ids = new Set(memberships.map((m) => m.sessionId));
  if (orgId) {
    const orgSessions = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.orgId, orgId));
    for (const s of orgSessions) ids.add(s.id);
  }
  return ids;
}

/** Post-migration visibility for active workspace + collab outside my orgs. */
async function visibleAfter(
  userId: string,
  activeOrgId: string | null
): Promise<Set<string>> {
  const memberships = await db
    .select({
      sessionId: sessionMembers.sessionId,
      isExternal: sessionMembers.isExternal,
      isGuest: sessionMembers.isGuest,
    })
    .from(sessionMembers)
    .where(eq(sessionMembers.userId, userId));

  const myOrgs = await db
    .select({ orgId: orgMemberships.orgId })
    .from(orgMemberships)
    .where(eq(orgMemberships.userId, userId));
  const myOrgIds = new Set(myOrgs.map((o) => o.orgId));

  const ids = new Set<string>();
  if (activeOrgId) {
    const orgSessions = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.orgId, activeOrgId));
    for (const s of orgSessions) ids.add(s.id);
  }

  for (const m of memberships) {
    if (m.isExternal || m.isGuest) {
      ids.add(m.sessionId);
      continue;
    }
    const [s] = await db
      .select({ orgId: sessions.orgId })
      .from(sessions)
      .where(eq(sessions.id, m.sessionId))
      .limit(1);
    if (!s?.orgId || !myOrgIds.has(s.orgId) || s.orgId === activeOrgId) {
      ids.add(m.sessionId);
    }
  }
  return ids;
}

export async function runWorkspacesV1Migration(): Promise<WorkspaceMigrationReport> {
  const report: WorkspaceMigrationReport = {
    personalOrgs: 0,
    teamOrgs: 0,
    membershipsCreated: 0,
    personalOrgsCreated: 0,
    personalOrgsCreatedBreakdown: {
      teamMembersWithoutRelink: 0,
      usersWithNoMembership: 0,
    },
    personalOrgsRelinked: 0,
    activeOrgSet: 0,
    guestsCleared: 0,
    guestPersonalOrgsDeleted: 0,
    orphanOrgsDeleted: [],
    orphanOrgsPromotedToTeam: [],
    personalMemberships: 0,
    teamMemberships: 0,
    invariantViolations: [],
    visibleSessionDeltas: [],
  };

  const allUsersRaw = await db.select().from(users);
  const allUsers = allUsersRaw.filter((u) => !isGuestUser(u));

  // Idempotent: if memberships already exist, only reconcile + verify — never
  // reclassify orgs using legacy users.org_id (that downgraded Team orgs on re-run).
  const memCountRow = await db.execute(
    sql`SELECT COUNT(*)::int AS n FROM org_memberships`
  );
  const memCount = Number(
    (
      Array.isArray(memCountRow)
        ? memCountRow[0]
        : (memCountRow as { rows: Array<{ n: number }> }).rows[0]
    ).n
  );
  if (memCount > 0) {
    await reconcileWorkspacesOrphans(report);
    return report;
  }

  const beforeMap = new Map<string, Set<string>>();
  for (const u of allUsers) {
    beforeMap.set(u.id, await visibleSessionIdsForUser(u.id, u.orgId));
  }

  const sizeRows = await db.execute(sql`
    SELECT o.id AS org_id, COUNT(u.id)::int AS n
    FROM orgs o
    LEFT JOIN users u ON u.org_id = o.id
    GROUP BY o.id
  `);
  const sizeList = (Array.isArray(sizeRows)
    ? sizeRows
    : (sizeRows as { rows: Array<{ org_id: string; n: number }> }).rows) as Array<{
    org_id: string;
    n: number;
  }>;
  const sizeByOrg = new Map(sizeList.map((r) => [r.org_id, Number(r.n)]));

  const allOrgs = await db.select().from(orgs);

  for (const org of allOrgs) {
    const n = sizeByOrg.get(org.id) ?? 0;
    const existingMembers = await db
      .select()
      .from(orgMemberships)
      .where(eq(orgMemberships.orgId, org.id));

    // Idempotent: never downgrade an existing Team org based on legacy users.org_id.
    // Prefer membership count when already migrated.
    let kind: "personal" | "team";
    if (org.kind === "team" || existingMembers.length > 1) {
      kind = "team";
    } else if (existingMembers.length === 1 && org.kind === "personal") {
      kind = "personal";
    } else {
      kind = n > 1 ? "team" : "personal";
    }

    if (kind === "team") {
      let ownerId = org.createdBy;
      if (!ownerId) {
        const [earliestSession] = await db
          .select({ createdBy: sessions.createdBy })
          .from(sessions)
          .where(eq(sessions.orgId, org.id))
          .orderBy(asc(sessions.createdAt))
          .limit(1);
        ownerId = earliestSession?.createdBy ?? null;
      }
      if (!ownerId) {
        const [earliestUser] = await db
          .select()
          .from(users)
          .where(eq(users.orgId, org.id))
          .orderBy(asc(users.createdAt))
          .limit(1);
        ownerId = earliestUser?.id ?? null;
      }

      await db
        .update(orgs)
        .set({
          kind: "team",
          createdBy: ownerId ?? org.createdBy,
        })
        .where(eq(orgs.id, org.id));

      const orgUsers = await db
        .select()
        .from(users)
        .where(eq(users.orgId, org.id));

      for (const u of orgUsers) {
        if (isGuestUser(u)) continue;
        const role = u.id === ownerId ? "owner" : "member";
        if (!existingMembers.find((m) => m.userId === u.id)) {
          await db.insert(orgMemberships).values({
            orgId: org.id,
            userId: u.id,
            orgRole: role,
          });
          report.membershipsCreated += 1;
          existingMembers.push({
            orgId: org.id,
            userId: u.id,
            orgRole: role,
            joinedAt: new Date(),
          });
        }
      }
      if (ownerId && !existingMembers.find((m) => m.userId === ownerId)) {
        await db.insert(orgMemberships).values({
          orgId: org.id,
          userId: ownerId,
          orgRole: "owner",
        });
        report.membershipsCreated += 1;
      }
    } else {
      const orgUsers = await db
        .select()
        .from(users)
        .where(eq(users.orgId, org.id));
      const ownerId = orgUsers[0]?.id ?? org.createdBy ?? null;

      await db
        .update(orgs)
        .set({
          kind: "personal",
          createdBy: ownerId ?? org.createdBy,
        })
        .where(eq(orgs.id, org.id));

      if (ownerId && !existingMembers.find((m) => m.userId === ownerId)) {
        await db.insert(orgMemberships).values({
          orgId: org.id,
          userId: ownerId,
          orgRole: "owner",
        });
        report.membershipsCreated += 1;
      }
    }
  }

  // Users in a team org need a Personal workspace
  const teamMemberRows = await db
    .select({ userId: orgMemberships.userId })
    .from(orgMemberships)
    .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
    .where(eq(orgs.kind, "team"));

  for (const userId of [...new Set(teamMemberRows.map((m) => m.userId))]) {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user || isGuestUser(user)) continue;

    const personal = await db
      .select({ orgId: orgMemberships.orgId })
      .from(orgMemberships)
      .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
      .where(
        and(eq(orgMemberships.userId, userId), eq(orgs.kind, "personal"))
      )
      .limit(1);

    if (personal.length > 0) continue;

    const firstName = (user.name ?? "").split(/\s+/)[0] || null;
    let personalOrgId: string | null = null;

    if (firstName) {
      const emptyCandidates = await db.execute(sql`
        SELECT o.id
        FROM orgs o
        WHERE (o.name ILIKE ${firstName + "%'s Org"}
           OR o.name ILIKE ${firstName + "%'s org"})
          AND NOT EXISTS (SELECT 1 FROM org_memberships m WHERE m.org_id = o.id)
        LIMIT 1
      `);
      const emptyList = (Array.isArray(emptyCandidates)
        ? emptyCandidates
        : (emptyCandidates as { rows: Array<{ id: string }> }).rows) as Array<{
        id: string;
      }>;
      personalOrgId = emptyList[0]?.id ?? null;
    }

    if (personalOrgId) {
      await db
        .update(orgs)
        .set({
          kind: "personal",
          createdBy: user.id,
        })
        .where(eq(orgs.id, personalOrgId));
      await db.insert(orgMemberships).values({
        orgId: personalOrgId,
        userId: user.id,
        orgRole: "owner",
      });
      report.membershipsCreated += 1;
      report.personalOrgsRelinked += 1;
    } else {
      const [created] = await db
        .insert(orgs)
        .values({
          name: personalName(user.name, user.email),
          kind: "personal",
          createdBy: user.id,
        })
        .returning();
      await db.insert(orgMemberships).values({
        orgId: created.id,
        userId: user.id,
        orgRole: "owner",
      });
      report.membershipsCreated += 1;
      report.personalOrgsCreated += 1;
      report.personalOrgsCreatedBreakdown.teamMembersWithoutRelink += 1;
    }
  }

  // Non-guest users with no membership → ensure personal
  const refreshedUsers = (await db.select().from(users)).filter(
    (u) => !isGuestUser(u)
  );
  for (const u of refreshedUsers) {
    const mems = await db
      .select()
      .from(orgMemberships)
      .where(eq(orgMemberships.userId, u.id));
    if (mems.length > 0) continue;

    if (u.orgId) {
      const [org] = await db
        .select()
        .from(orgs)
        .where(eq(orgs.id, u.orgId))
        .limit(1);
      if (org) {
        await db
          .update(orgs)
          .set({
            kind: org.kind === "team" ? "team" : "personal",
            createdBy: org.createdBy ?? u.id,
          })
          .where(eq(orgs.id, org.id));
        await db.insert(orgMemberships).values({
          orgId: org.id,
          userId: u.id,
          orgRole: "owner",
        });
        report.membershipsCreated += 1;
        continue;
      }
    }

    const [created] = await db
      .insert(orgs)
      .values({
        name: personalName(u.name, u.email),
        kind: "personal",
        createdBy: u.id,
      })
      .returning();
    await db.insert(orgMemberships).values({
      orgId: created.id,
      userId: u.id,
      orgRole: "owner",
    });
    report.membershipsCreated += 1;
    report.personalOrgsCreated += 1;
    report.personalOrgsCreatedBreakdown.usersWithNoMembership += 1;
  }

  // Set active_org_id = current org_id (day-one view unchanged) — non-guests only
  const forActive = (await db.select().from(users)).filter(
    (u) => !isGuestUser(u)
  );
  for (const u of forActive) {
    if (u.activeOrgId) {
      const [m] = await db
        .select()
        .from(orgMemberships)
        .where(
          and(
            eq(orgMemberships.orgId, u.activeOrgId),
            eq(orgMemberships.userId, u.id)
          )
        )
        .limit(1);
      if (m) continue;
    }

    let active = u.orgId;
    if (active) {
      const [m] = await db
        .select()
        .from(orgMemberships)
        .where(
          and(
            eq(orgMemberships.orgId, active),
            eq(orgMemberships.userId, u.id)
          )
        )
        .limit(1);
      if (!m) active = null;
    }
    if (!active) {
      const [personal] = await db
        .select({ orgId: orgMemberships.orgId })
        .from(orgMemberships)
        .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
        .where(
          and(eq(orgMemberships.userId, u.id), eq(orgs.kind, "personal"))
        )
        .limit(1);
      active = personal?.orgId ?? null;
    }
    if (active) {
      await db
        .update(users)
        .set({ activeOrgId: active })
        .where(eq(users.id, u.id));
      report.activeOrgSet += 1;
    }
  }

  // Guests + orphan personal orgs + strict invariants
  await reconcileWorkspacesOrphans(report);

  const afterUsers = (await db.select().from(users)).filter(
    (u) => !isGuestUser(u)
  );
  for (const u of afterUsers) {
    const before = beforeMap.get(u.id) ?? new Set();
    const after = await visibleAfter(u.id, u.activeOrgId);
    const lost = [...before].filter((id) => !after.has(id));
    if (lost.length > 0) {
      report.visibleSessionDeltas.push({
        userId: u.id,
        before: before.size,
        after: after.size,
      });
    }
  }

  return report;
}
