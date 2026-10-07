/**
 * Part 2 organization settings acceptance.
 * Prefixed namespace `verify-orgset-*`; cleans up users/orgs created.
 * Run: node -r ./scripts/shim-server-only.cjs --import tsx scripts/verify-org-settings.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

async function main() {
  const { and, eq, or, sql } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const {
    controlRequests,
    orgAuditEvents,
    orgInvites,
    orgMemberships,
    orgs,
    sessionEvents,
    sessionMembers,
    sessions,
    users,
  } = await import("../src/db/schema");
  const {
    ensurePersonalWorkspace,
    createTeamOrganization,
    getActiveWorkspace,
  } = await import("../src/lib/org/workspace");
  const {
    renameOrganization,
    listOrgMembers,
    changeOrgMemberRole,
    removeOrgMember,
    transferOwnership,
    createOrgInviteForSettings,
    listOrgAuditEvents,
    getMemberRemovalImpact,
  } = await import("../src/lib/org/org-admin");
  const { listOwnSessionEvents } = await import("../src/lib/sessions/events");
  const { publishAccessRevoked } = await import("../src/lib/realtime");

  const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
  const pass = (name: string, detail?: string) => {
    results.push({ name, ok: true, detail });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
  };
  const fail = (name: string, detail: string) => {
    results.push({ name, ok: false, detail });
    console.error(`  ✗ ${name} — ${detail}`);
  };
  async function expectStatus(
    name: string,
    fn: () => Promise<unknown>,
    status: number
  ) {
    try {
      await fn();
      fail(name, `expected ${status}, got success`);
    } catch (e) {
      const s = (e as { status?: number }).status;
      if (s === status) pass(name, String(status));
      else fail(name, `expected ${status}, got ${s ?? e}`);
    }
  }

  const stamp = Date.now();
  const PREFIX = `verify-orgset-${stamp}`;
  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];
  const createdSessionIds: string[] = [];

  async function makeUser(label: string) {
    const [u] = await db
      .insert(users)
      .values({
        clerkId: `${PREFIX}-${label}`,
        name: label,
        email: `${label.toLowerCase()}-${stamp}@orgset.test`,
        orgId: null,
      })
      .returning();
    createdUserIds.push(u.id);
    const withPersonal = await ensurePersonalWorkspace(u);
    if (withPersonal.activeOrgId) createdOrgIds.push(withPersonal.activeOrgId);
    return withPersonal;
  }

  async function actor(id: string) {
    return (await db.select().from(users).where(eq(users.id, id)))[0]!;
  }

  async function cleanup() {
    console.log("\n=== Cleanup ===");
    // Clear active_org_id first so org deletes don't hit FK
    for (const uid of createdUserIds) {
      await db
        .update(users)
        .set({ activeOrgId: null })
        .where(eq(users.id, uid));
    }
    for (const sid of createdSessionIds) {
      await db.delete(controlRequests).where(eq(controlRequests.sessionId, sid));
      await db.delete(sessionEvents).where(eq(sessionEvents.sessionId, sid));
      await db.delete(sessionMembers).where(eq(sessionMembers.sessionId, sid));
      await db.delete(sessions).where(eq(sessions.id, sid));
    }
    // Any leftover sessions on created orgs
    for (const oid of [...new Set(createdOrgIds)]) {
      const sess = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.orgId, oid));
      for (const s of sess) {
        await db
          .delete(controlRequests)
          .where(eq(controlRequests.sessionId, s.id));
        await db.delete(sessionEvents).where(eq(sessionEvents.sessionId, s.id));
        await db
          .delete(sessionMembers)
          .where(eq(sessionMembers.sessionId, s.id));
        await db.delete(sessions).where(eq(sessions.id, s.id));
      }
      await db
        .update(users)
        .set({ activeOrgId: null })
        .where(eq(users.activeOrgId, oid));
      await db.delete(orgAuditEvents).where(eq(orgAuditEvents.orgId, oid));
      await db.delete(orgInvites).where(eq(orgInvites.orgId, oid));
      await db.delete(orgMemberships).where(eq(orgMemberships.orgId, oid));
      await db.delete(orgs).where(eq(orgs.id, oid));
    }
    // Orphan memberships / personals for created users
    for (const uid of createdUserIds) {
      const mems = await db
        .select({ orgId: orgMemberships.orgId })
        .from(orgMemberships)
        .where(eq(orgMemberships.userId, uid));
      for (const m of mems) {
        await db
          .update(users)
          .set({ activeOrgId: null })
          .where(eq(users.activeOrgId, m.orgId));
        await db
          .delete(orgAuditEvents)
          .where(eq(orgAuditEvents.orgId, m.orgId));
        await db.delete(orgInvites).where(eq(orgInvites.orgId, m.orgId));
        await db
          .delete(orgMemberships)
          .where(eq(orgMemberships.orgId, m.orgId));
        await db.delete(orgs).where(eq(orgs.id, m.orgId));
      }
      await db
        .delete(orgAuditEvents)
        .where(
          or(
            eq(orgAuditEvents.actorUserId, uid),
            eq(orgAuditEvents.targetUserId, uid)
          )
        );
      await db.delete(users).where(eq(users.id, uid));
    }
    // Sweep any leftover prefix users
    await db.execute(sql`
      DELETE FROM users WHERE clerk_id LIKE ${PREFIX + "%"}
    `);
    console.log(`  cleaned ${createdUserIds.length} users / prefix ${PREFIX}`);
  }

  try {
    console.log(`\nPart 2 org settings — ${PREFIX}\n`);

    // Ensure audit table exists
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "org_audit_events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "org_id" uuid NOT NULL,
        "actor_user_id" uuid,
        "action" text NOT NULL,
        "target_user_id" uuid,
        "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
        "created_at" timestamptz DEFAULT now()
      )
    `);

    const owner = await makeUser("Owner");
    const admin = await makeUser("Admin");
    const member = await makeUser("Member");
    const member2 = await makeUser("Member2");
    const driver = await makeUser("Driver");

    const team = await createTeamOrganization({
      user: owner,
      name: `OrgSet Team ${stamp}`,
    });
    createdOrgIds.push(team.org.id);
    const teamId = team.org.id;

    await db
      .insert(orgMemberships)
      .values([
        { orgId: teamId, userId: admin.id, orgRole: "admin" },
        { orgId: teamId, userId: member.id, orgRole: "member" },
        { orgId: teamId, userId: member2.id, orgRole: "member" },
        { orgId: teamId, userId: driver.id, orgRole: "member" },
      ]);
    await db
      .update(users)
      .set({ activeOrgId: teamId })
      .where(
        or(
          eq(users.id, admin.id),
          eq(users.id, member.id),
          eq(users.id, member2.id),
          eq(users.id, driver.id)
        )
      );

        // --- Rename ---
    await renameOrganization({
      actor: await actor(owner.id),
      orgId: teamId,
      name: `OrgSet Team Renamed ${stamp}`,
    });
    pass("Owner can rename");

    await renameOrganization({
      actor: await actor(admin.id),
      orgId: teamId,
      name: `OrgSet Team ${stamp}`,
    });
    pass("Admin can rename");

    await expectStatus(
      "Member rename → 403",
      async () =>
        renameOrganization({
          actor: await actor(member.id),
          orgId: teamId,
          name: "Nope",
        }),
      403
    );

    // Personal rename + invite 409
    const personalOwner = await makeUser("PersonalOnly");
    const personalWs = await ensurePersonalWorkspace(personalOwner);
    const personalId = personalWs.activeOrgId!;
    createdOrgIds.push(personalId);
    await renameOrganization({
      actor: await actor(personalOwner.id),
      orgId: personalId,
      name: `Personal Renamed ${stamp}`,
    });
    pass("Personal workspace rename works");

    await expectStatus(
      "Invite into personal → 409",
      async () =>
        createOrgInviteForSettings({
          actor: await actor(personalOwner.id),
          orgId: personalId,
          email: `x-${stamp}@orgset.test`,
        }),
      409
    );

    await expectStatus(
      "Members list on personal → 409",
      async () =>
        listOrgMembers({
          actor: await actor(personalOwner.id),
          orgId: personalId,
        }),
      409
    );

    // --- Members table + search ---
    const allMembers = await listOrgMembers({
      actor: await actor(owner.id),
      orgId: teamId,
    });
    if (allMembers.length >= 5 && allMembers.every((m) => m.orgRole)) {
      pass("Members table lists roles", `${allMembers.length} members`);
    } else {
      fail("Members table", `count=${allMembers.length}`);
    }
    const searched = await listOrgMembers({
      actor: await actor(owner.id),
      orgId: teamId,
      search: "Driver",
    });
    if (searched.length === 1 && searched[0]!.name === "Driver") {
      pass("Members search works");
    } else {
      fail("Members search", JSON.stringify(searched.map((m) => m.name)));
    }

    // --- Role changes ---
    await changeOrgMemberRole({
      actor: await actor(owner.id),
      orgId: teamId,
      targetUserId: member2.id,
      orgRole: "admin",
    });
    const m2 = await db
      .select()
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.orgId, teamId),
          eq(orgMemberships.userId, member2.id)
        )
      );
    if (m2[0]?.orgRole === "admin") pass("Owner promotes Member → Admin");
    else fail("Owner promote", m2[0]?.orgRole ?? "missing");

    // demote back for later leave tests
    await changeOrgMemberRole({
      actor: await actor(owner.id),
      orgId: teamId,
      targetUserId: member2.id,
      orgRole: "member",
    });

    await expectStatus(
      "Admin cannot promote to Admin → 403",
      async () =>
        changeOrgMemberRole({
          actor: await actor(admin.id),
          orgId: teamId,
          targetUserId: member.id,
          orgRole: "admin",
        }),
      403
    );

    await expectStatus(
      "Admin cannot change own role → 403",
      async () =>
        changeOrgMemberRole({
          actor: await actor(admin.id),
          orgId: teamId,
          targetUserId: admin.id,
          orgRole: "member",
        }),
      403
    );

    // Create a second admin to test Admin cannot touch Admins
    await changeOrgMemberRole({
      actor: await actor(owner.id),
      orgId: teamId,
      targetUserId: member2.id,
      orgRole: "admin",
    });
    await expectStatus(
      "Admin cannot touch Admins → 403",
      async () =>
        changeOrgMemberRole({
          actor: await actor(admin.id),
          orgId: teamId,
          targetUserId: member2.id,
          orgRole: "member",
        }),
      403
    );
    await changeOrgMemberRole({
      actor: await actor(owner.id),
      orgId: teamId,
      targetUserId: member2.id,
      orgRole: "member",
    });

    // --- Remove permissions ---
    const sacrificial = await makeUser("Sacrificial");
    await db.insert(orgMemberships).values({
      orgId: teamId,
      userId: sacrificial.id,
      orgRole: "member",
    });

    await removeOrgMember({
      actor: await actor(admin.id),
      orgId: teamId,
      targetUserId: sacrificial.id,
      reason: "member_removed",
    });
    const gone = await db
      .select()
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.orgId, teamId),
          eq(orgMemberships.userId, sacrificial.id)
        )
      );
    if (gone.length === 0) pass("Admin removes a Member");
    else fail("Admin remove Member", "still present");

    await expectStatus(
      "Admin cannot remove Owner → 403",
      async () =>
        removeOrgMember({
          actor: await actor(admin.id),
          orgId: teamId,
          targetUserId: owner.id,
          reason: "member_removed",
        }),
      403
    );

    await expectStatus(
      "Admin cannot remove self via DELETE → 400",
      async () =>
        removeOrgMember({
          actor: await actor(admin.id),
          orgId: teamId,
          targetUserId: admin.id,
          reason: "member_removed",
        }),
      400
    );

    // Admin removing another admin (need second admin who isn't self)
    const adminB = await makeUser("AdminB");
    await db.insert(orgMemberships).values({
      orgId: teamId,
      userId: adminB.id,
      orgRole: "admin",
    });
    await expectStatus(
      "Admin cannot remove other Admin → 403",
      async () =>
        removeOrgMember({
          actor: await actor(admin.id),
          orgId: teamId,
          targetUserId: adminB.id,
          reason: "member_removed",
        }),
      403
    );

    // --- Owner leave / transfer ---
    await expectStatus(
      "Owner cannot leave → 409",
      async () =>
        removeOrgMember({
          actor: await actor(owner.id),
          orgId: teamId,
          targetUserId: owner.id,
          reason: "member_left",
        }),
      409
    );

    await transferOwnership({
      actor: await actor(owner.id),
      orgId: teamId,
      newOwnerUserId: admin.id,
      confirmName: `OrgSet Team ${stamp}`,
    });
    const ownerRole = await db
      .select()
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.orgId, teamId),
          eq(orgMemberships.userId, owner.id)
        )
      );
    const adminRole = await db
      .select()
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.orgId, teamId),
          eq(orgMemberships.userId, admin.id)
        )
      );
    if (ownerRole[0]?.orgRole === "admin" && adminRole[0]?.orgRole === "owner") {
      pass("Transfer: previous Owner → Admin, new Owner set");
    } else {
      fail(
        "Transfer roles",
        `owner=${ownerRole[0]?.orgRole} admin=${adminRole[0]?.orgRole}`
      );
    }

    // Previous owner (now admin) can leave — but keep them for rest of tests;
    // use member2 leave instead after transfer back? Spec: after transfer, previous Owner is Admin and can leave
    // Transfer back so admin stays usable, then have a dedicated leaver
    await transferOwnership({
      actor: await actor(admin.id),
      orgId: teamId,
      newOwnerUserId: owner.id,
      confirmName: `OrgSet Team ${stamp}`,
    });
    // Re-transfer briefly to prove leave works for ex-owner
    await transferOwnership({
      actor: await actor(owner.id),
      orgId: teamId,
      newOwnerUserId: admin.id,
      confirmName: `OrgSet Team ${stamp}`,
    });
    await removeOrgMember({
      actor: await actor(owner.id),
      orgId: teamId,
      targetUserId: owner.id,
      reason: "member_left",
    });
    const ownerStill = await db
      .select()
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.orgId, teamId),
          eq(orgMemberships.userId, owner.id)
        )
      );
    if (ownerStill.length === 0) {
      pass("After transfer, previous Owner can leave");
    } else {
      fail("Previous owner leave", "still a member");
    }

    // Re-add owner as admin for remaining session tests; make admin the org owner
    await db.insert(orgMemberships).values({
      orgId: teamId,
      userId: owner.id,
      orgRole: "admin",
    });
    // Transfer ownership back to a stable "OrgOwner" = admin for session ownership tests
    // Actually admin is already owner. Good.

    // --- Remove driving member ---
    const [driveSession] = await db
      .insert(sessions)
      .values({
        orgId: teamId,
        title: `${PREFIX}-drive`,
        createdBy: admin.id,
        controllerUserId: driver.id,
        controlMode: "request",
        status: "active",
        visibility: "internal_only",
      })
      .returning();
    createdSessionIds.push(driveSession.id);
    await db.insert(sessionMembers).values([
      { sessionId: driveSession.id, userId: admin.id, role: "owner" },
      { sessionId: driveSession.id, userId: driver.id, role: "pilot" },
    ]);

    const impact = await getMemberRemovalImpact({
      orgId: teamId,
      userId: driver.id,
    });
    if (impact.drivingCount === 1) pass("Impact counts driving session");
    else fail("Impact driving", String(impact.drivingCount));

    await removeOrgMember({
      actor: await actor(admin.id),
      orgId: teamId,
      targetUserId: driver.id,
      reason: "member_removed",
    });
    const [afterDrive] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, driveSession.id));
    if (afterDrive?.controllerUserId === admin.id) {
      pass("Remove driver → control returns to session Owner");
    } else {
      fail("Control return", String(afterDrive?.controllerUserId));
    }
    const driveEvents = await listOwnSessionEvents(driveSession.id);
    const revoked = driveEvents.find((e) => e.eventType === "control_revoked");
    const payload = (revoked?.payload ?? {}) as Record<string, unknown>;
    if (
      revoked &&
      payload.reason === "removed_from_org" &&
      payload.actor === "system"
    ) {
      pass("control_revoked in timeline");
    } else {
      fail("control_revoked event", JSON.stringify(payload));
    }

    // --- Remove session owner ---
    const sessionOwner = await makeUser("SessionOwner");
    await db.insert(orgMemberships).values({
      orgId: teamId,
      userId: sessionOwner.id,
      orgRole: "member",
    });
    await db
      .update(users)
      .set({ activeOrgId: teamId })
      .where(eq(users.id, sessionOwner.id));

    const [ownedSession] = await db
      .insert(sessions)
      .values({
        orgId: teamId,
        title: `${PREFIX}-owned`,
        createdBy: sessionOwner.id,
        controllerUserId: sessionOwner.id,
        controlMode: "request",
        status: "active",
        visibility: "internal_only",
      })
      .returning();
    createdSessionIds.push(ownedSession.id);
    await db.insert(sessionMembers).values([
      { sessionId: ownedSession.id, userId: sessionOwner.id, role: "owner" },
      { sessionId: ownedSession.id, userId: member.id, role: "pilot" },
    ]);

    await removeOrgMember({
      actor: await actor(admin.id),
      orgId: teamId,
      targetUserId: sessionOwner.id,
      reason: "member_removed",
    });
    const ownedMembers = await db
      .select()
      .from(sessionMembers)
      .where(eq(sessionMembers.sessionId, ownedSession.id));
    const orgOwnerRow = ownedMembers.find((m) => m.userId === admin.id);
    const removedRow = ownedMembers.find((m) => m.userId === sessionOwner.id);
    if (orgOwnerRow?.role === "owner" && !removedRow) {
      pass("Org Owner becomes session Owner on removal");
    } else {
      fail(
        "Session ownership transfer",
        JSON.stringify(ownedMembers.map((m) => ({ u: m.userId, r: m.role })))
      );
    }
    const ownEvents = await listOwnSessionEvents(ownedSession.id);
    const roleChange = ownEvents.find(
      (e) =>
        e.eventType === "role_change" &&
        (e.payload as Record<string, unknown>)?.reason ===
          "ownership_transferred_on_removal"
    );
    if (roleChange) pass("role_change ownership_transferred_on_removal");
    else fail("role_change event", "missing");

    // Removed user's active_org_id → Personal
    const [removedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, sessionOwner.id));
    const personalOfRemoved = await db
      .select({ orgId: orgMemberships.orgId })
      .from(orgMemberships)
      .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
      .where(
        and(
          eq(orgMemberships.userId, sessionOwner.id),
          eq(orgs.kind, "personal")
        )
      )
      .limit(1);
    if (
      removedUser?.activeOrgId &&
      personalOfRemoved[0] &&
      removedUser.activeOrgId === personalOfRemoved[0].orgId
    ) {
      pass("Removed member lands in Personal workspace");
    } else {
      fail(
        "active_org_id → Personal",
        `active=${removedUser?.activeOrgId} personal=${personalOfRemoved[0]?.orgId}`
      );
    }

    // Other teams intact — give sessionOwner a second team first? They were only on one.
    // Create second team for member, remove from first — other team intact
    const dual = await makeUser("DualTeam");
    await db.insert(orgMemberships).values({
      orgId: teamId,
      userId: dual.id,
      orgRole: "member",
    });
    const otherTeam = await createTeamOrganization({
      user: dual,
      name: `OrgSet Other ${stamp}`,
    });
    createdOrgIds.push(otherTeam.org.id);
    // dual is owner of otherTeam; also member of teamId
    await db
      .update(users)
      .set({ activeOrgId: teamId })
      .where(eq(users.id, dual.id));
    await removeOrgMember({
      actor: await actor(admin.id),
      orgId: teamId,
      targetUserId: dual.id,
      reason: "member_removed",
    });
    const dualOther = await db
      .select()
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.orgId, otherTeam.org.id),
          eq(orgMemberships.userId, dual.id)
        )
      );
    if (dualOther.length === 1 && dualOther[0]!.orgRole === "owner") {
      pass("Other teams intact after removal");
    } else {
      fail("Other teams", JSON.stringify(dualOther));
    }

    // --- Activity ---
    const audit = await listOrgAuditEvents(teamId, 20);
    const actions = new Set(audit.map((a) => a.action));
    const needed = [
      "org_renamed",
      "member_role_changed",
      "member_removed",
      "member_left",
      "ownership_transferred",
    ];
    const missing = needed.filter((a) => !actions.has(a));
    if (missing.length === 0) {
      pass("Org Activity shows each action", `${audit.length} events`);
    } else {
      fail("Org Activity", `missing ${missing.join(",")}; have ${[...actions]}`);
    }

    // Invite create for activity
    await createOrgInviteForSettings({
      actor: await actor(admin.id),
      orgId: teamId,
      email: `invitee-${stamp}@orgset.test`,
    });
    const audit2 = await listOrgAuditEvents(teamId, 20);
    if (audit2.some((a) => a.action === "member_invited")) {
      pass("member_invited in Activity");
    } else {
      fail("member_invited", "missing");
    }

    // --- Invite routes: Member 403 / personal 409 (both code paths) ---
    // /api/orgs/:orgId/invites → createOrgInviteForSettings
    await expectStatus(
      "Member invite via /api/orgs/:orgId/invites → 403",
      async () =>
        createOrgInviteForSettings({
          actor: await actor(member.id),
          orgId: teamId,
          email: `member-block-${stamp}@orgset.test`,
        }),
      403
    );
    // /api/org/invites → getActiveWorkspace + createOrgInviteForSettings
    await db
      .update(users)
      .set({ activeOrgId: teamId })
      .where(eq(users.id, member.id));
    await expectStatus(
      "Member invite via /api/org/invites (active workspace) → 403",
      async () => {
        const u = await actor(member.id);
        const { org } = await getActiveWorkspace(u);
        return createOrgInviteForSettings({
          actor: u,
          orgId: org.id,
          email: `member-legacy-${stamp}@orgset.test`,
        });
      },
      403
    );

    await db
      .update(users)
      .set({ activeOrgId: personalId })
      .where(eq(users.id, personalOwner.id));
    await expectStatus(
      "Invite personal via /api/orgs/:orgId/invites → 409",
      async () =>
        createOrgInviteForSettings({
          actor: await actor(personalOwner.id),
          orgId: personalId,
          email: `pers-${stamp}@orgset.test`,
        }),
      409
    );
    await expectStatus(
      "Invite personal via /api/org/invites (active workspace) → 409",
      async () => {
        const u = await actor(personalOwner.id);
        const { org } = await getActiveWorkspace(u);
        return createOrgInviteForSettings({
          actor: u,
          orgId: org.id,
          email: `pers-legacy-${stamp}@orgset.test`,
        });
      },
      409
    );

    // Instant access_revoked publish (does not throw; Redis best-effort)
    await publishAccessRevoked({
      sessionId: driveSession.id,
      targetUserId: driver.id,
      orgName: `OrgSet Team ${stamp}`,
    });
    pass("publishAccessRevoked on removal path (no throw)");
  } finally {
    await cleanup();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${results.length - failed.length}/${results.length} passed` +
      (failed.length ? `, ${failed.length} failed` : "")
  );
  if (failed.length) process.exit(1);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
