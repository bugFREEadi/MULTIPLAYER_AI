/**
 * Workspace v1 verify — invariants, guests, signup paths, no users.org_id writes.
 * Run: node -r ./scripts/shim-server-only.cjs --import tsx scripts/verify-workspaces-v1.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

async function main() {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { sql } = await import("drizzle-orm");
  const { orgMemberships, orgs, users } = await import("../src/db/schema");
  const {
    ensurePersonalWorkspace,
    addTeamMembershipAndSwitch,
    createTeamOrganization,
    userIsOrgMember,
  } = await import("../src/lib/org/workspace");
  const { reconcileWorkspacesOrphans } = await import(
    "../src/lib/workspace-migrate"
  );
  const fs = await import("fs");
  const path = await import("path");

  const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
  const pass = (name: string, detail?: string) => {
    results.push({ name, ok: true, detail });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
  };
  const fail = (name: string, detail: string) => {
    results.push({ name, ok: false, detail });
    console.error(`  ✗ ${name} — ${detail}`);
  };

  const emptyReport = () => ({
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
    orphanOrgsDeleted: [] as Array<{ id: string; name: string }>,
    orphanOrgsPromotedToTeam: [] as Array<{
      id: string;
      name: string;
      ownerId: string | null;
      reason: string;
    }>,
    personalMemberships: 0,
    teamMemberships: 0,
    invariantViolations: [] as string[],
    visibleSessionDeltas: [] as Array<{
      userId: string;
      before: number;
      after: number;
    }>,
  });

  const report = emptyReport();
  await reconcileWorkspacesOrphans(report);

  console.log("\n=== Reconcile snapshot ===");
  console.log(
    JSON.stringify(
      {
        personalOrgs: report.personalOrgs,
        teamOrgs: report.teamOrgs,
        personalMemberships: report.personalMemberships,
        teamMemberships: report.teamMemberships,
        guestsCleared: report.guestsCleared,
        guestPersonalOrgsDeleted: report.guestPersonalOrgsDeleted,
        orphanOrgsDeleted: report.orphanOrgsDeleted,
        orphanOrgsPromotedToTeam: report.orphanOrgsPromotedToTeam,
        invariantViolations: report.invariantViolations,
      },
      null,
      2
    )
  );

  if (report.invariantViolations.length === 0) {
    pass("invariants", "0 violations");
  } else {
    fail("invariants", report.invariantViolations.slice(0, 10).join("; "));
  }

  if (report.personalOrgs === report.personalMemberships) {
    pass(
      "personalOrgs === personalMemberships",
      String(report.personalOrgs)
    );
  } else {
    fail(
      "personalOrgs === personalMemberships",
      `${report.personalOrgs} vs ${report.personalMemberships}`
    );
  }

  const guestBad = await db.execute(sql`
    SELECT COUNT(*)::int AS n FROM users u
    WHERE u.clerk_id LIKE 'guest:%'
      AND (
        u.active_org_id IS NOT NULL
        OR u.org_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM org_memberships m WHERE m.user_id = u.id)
      )
  `);
  const guestN = Number(
    (
      Array.isArray(guestBad)
        ? guestBad[0]
        : (guestBad as { rows: Array<{ n: number }> }).rows[0]
    ).n
  );
  if (guestN === 0) pass("guests have no org/membership/active");
  else fail("guests clean", `${guestN} guests still linked`);

  function walk(dir: string, acc: string[] = []) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === "node_modules") continue;
        walk(p, acc);
      } else if (/\.tsx?$/.test(ent.name)) acc.push(p);
    }
    return acc;
  }

  // Scan for users.org_id writes: update(users).set({ ... orgId: ... }) where orgId is not activeOrgId
  const orgIdWriters: string[] = [];
  for (const file of walk("src")) {
    if (file.includes("workspace-migrate") || file.endsWith("schema.ts"))
      continue;
    const text = fs.readFileSync(file, "utf8");
    const re =
      /update\(\s*users\s*\)[\s\S]{0,120}?\.set\(\{([\s\S]*?)\}\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const body = m[1];
      if (/(^|[,{\n]\s*)orgId\s*:/.test(body)) {
        const line = text.slice(0, m.index).split("\n").length;
        orgIdWriters.push(`${file}:${line}`);
      }
    }
  }
  if (orgIdWriters.length === 0) pass("no users.org_id writes");
  else fail("no users.org_id writes", orgIdWriters.join(", "));

  // Path B signup
  const stamp = Date.now();
  const [fresh] = await db
    .insert(users)
    .values({
      clerkId: `verify-ws-signup-${stamp}`,
      name: `Verify Signup ${stamp}`,
      email: `verify.signup.${stamp}@example.com`,
      orgId: null,
      activeOrgId: null,
    })
    .returning();
  const provisioned = await ensurePersonalWorkspace(fresh);
  const personalMem = await db
    .select({
      orgId: orgMemberships.orgId,
      role: orgMemberships.orgRole,
      kind: orgs.kind,
    })
    .from(orgMemberships)
    .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
    .where(eq(orgMemberships.userId, provisioned.id));
  if (
    personalMem.length === 1 &&
    personalMem[0].kind === "personal" &&
    personalMem[0].role === "owner" &&
    provisioned.activeOrgId === personalMem[0].orgId
  ) {
    pass("Path B signup → personal + owner + active");
  } else {
    fail("Path B signup", JSON.stringify(personalMem));
  }

  // Path A: personal + team, active = team
  const team = await createTeamOrganization({
    user: provisioned,
    name: `Verify PathA Team ${stamp}`,
  });
  const [invitee] = await db
    .insert(users)
    .values({
      clerkId: `verify-ws-patha-${stamp}`,
      name: `PathA User ${stamp}`,
      email: `patha.${stamp}@example.com`,
      orgId: null,
      activeOrgId: null,
    })
    .returning();
  const inviteePersonal = await ensurePersonalWorkspace(invitee);
  await addTeamMembershipAndSwitch({
    userId: inviteePersonal.id,
    orgId: team.org.id,
    completeOnboarding: true,
  });
  const [inviteeAfter] = await db
    .select()
    .from(users)
    .where(eq(users.id, invitee.id));
  const inviteeMems = await db
    .select({ kind: orgs.kind, role: orgMemberships.orgRole })
    .from(orgMemberships)
    .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
    .where(eq(orgMemberships.userId, invitee.id));
  const hasPersonal = inviteeMems.some(
    (m) => m.kind === "personal" && m.role === "owner"
  );
  const hasTeam = inviteeMems.some((m) => m.kind === "team");
  if (hasPersonal && hasTeam && inviteeAfter?.activeOrgId === team.org.id) {
    pass("Path A → personal + team membership, active=team");
  } else {
    fail(
      "Path A signup",
      JSON.stringify({ inviteeMems, active: inviteeAfter?.activeOrgId })
    );
  }

  // Guest ensurePersonal no-op
  const [guest] = await db
    .insert(users)
    .values({
      clerkId: `guest:verify-${stamp}`,
      name: "Guest Verify",
      orgId: null,
      activeOrgId: null,
    })
    .returning();
  await ensurePersonalWorkspace(guest);
  const guestMems = await db
    .select()
    .from(orgMemberships)
    .where(eq(orgMemberships.userId, guest.id));
  const [guestAfter] = await db
    .select()
    .from(users)
    .where(eq(users.id, guest.id));
  if (guestMems.length === 0 && !guestAfter?.activeOrgId) {
    pass("ensurePersonalWorkspace no-op for guests");
  } else {
    fail("guest ensurePersonal", "guest got membership/active");
  }

  const inTeam = await userIsOrgMember(team.org.id, invitee.id);
  if (inTeam) pass("isExternal compares org_memberships of session org");
  else fail("org_memberships check", "invitee not in team");

  // Cleanup verify rows (leave orphan orgs for reconcile; don't delete users — FK created_by)
  for (const uid of [fresh.id, invitee.id, guest.id]) {
    await db.delete(orgMemberships).where(eq(orgMemberships.userId, uid));
    await db
      .update(users)
      .set({ activeOrgId: null, orgId: null })
      .where(eq(users.id, uid));
  }
  await reconcileWorkspacesOrphans(emptyReport());

  // Soft-disable verify users so they don't fail user_missing_personal
  // (they have no memberships now — either re-ensure personal or mark as guest-like)
  // Re-attach personal for non-guest verify users so invariants stay green
  await ensurePersonalWorkspace(
    (await db.select().from(users).where(eq(users.id, fresh.id)))[0]!
  );
  await ensurePersonalWorkspace(
    (await db.select().from(users).where(eq(users.id, invitee.id)))[0]!
  );
  // guest stays clean
  const final = emptyReport();
  await reconcileWorkspacesOrphans(final);
  if (final.invariantViolations.length === 0) {
    pass("post-cleanup invariants");
  } else {
    fail("post-cleanup invariants", final.invariantViolations.join("; "));
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
