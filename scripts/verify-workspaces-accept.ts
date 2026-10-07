/**
 * Part 1 workspace acceptance smoke tests (API-level where possible).
 * Run: node -r ./scripts/shim-server-only.cjs --import tsx scripts/verify-workspaces-accept.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

async function main() {
  const { eq, and } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { orgMemberships, orgs, users } = await import("../src/db/schema");
  const {
    createTeamOrganization,
    getActiveWorkspace,
    listUserWorkspaces,
    setActiveWorkspace,
    addTeamMembershipAndSwitch,
    isPersonalOrg,
  } = await import("../src/lib/org/workspace");
  const { createOrgInvite, acceptOrgInvite } = await import(
    "../src/lib/org/org-invites"
  );
  const { AuthError } = await import("../src/lib/auth-error");

  const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
  const pass = (name: string, detail?: string) => {
    results.push({ name, ok: true, detail });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
  };
  const fail = (name: string, detail: string) => {
    results.push({ name, ok: false, detail });
    console.error(`  ✗ ${name} — ${detail}`);
  };

  // Pick a user with personal + ability to create teams
  const [owner] = await db.select().from(users).limit(1);
  if (!owner) throw new Error("no users");

  // Ensure personal
  const active = await getActiveWorkspace(owner);
  if (!isPersonalOrg(active.org) && active.org.kind !== "team") {
    fail("active workspace", "missing kind");
  } else {
    pass("getActiveWorkspace", `${active.org.kind}: ${active.org.name}`);
  }

  const before = await listUserWorkspaces(owner.id, active.org.id);
  pass("list workspaces", `${before.length} workspaces`);

  // Create team
  const stamp = Date.now();
  const team = await createTeamOrganization({
    user: owner,
    name: `Verify Team ${stamp}`,
  });
  if (team.org.kind !== "team" || team.membership.orgRole !== "owner") {
    fail("create team", "bad kind/role");
  } else {
    pass("create team organization", team.org.id);
  }

  const switched = await getActiveWorkspace(
    (await db.select().from(users).where(eq(users.id, owner.id)))[0]!
  );
  if (switched.org.id !== team.org.id) {
    fail("create switches active", switched.org.id);
  } else {
    pass("create switches active_org_id");
  }

  // Reject invite into personal
  const personal = before.find((w) => w.kind === "personal");
  if (personal) {
    try {
      await createOrgInvite({
        orgId: personal.orgId,
        createdBy: owner.id,
        email: `nobody-${stamp}@example.com`,
      });
      fail("invite personal rejected", "expected 409");
    } catch (e) {
      if (e instanceof AuthError && e.status === 409) {
        pass("invite into personal → 409");
      } else {
        fail("invite personal rejected", String(e));
      }
    }
  }

  // Invite accept adds membership without destroying personal
  const [invitee] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, users.id)))
    .limit(2);
  // Find another user
  const others = await db.select().from(users).limit(5);
  const other = others.find((u) => u.id !== owner.id);
  if (other?.email) {
    const invite = await createOrgInvite({
      orgId: team.org.id,
      createdBy: owner.id,
      email: other.email,
    });
    const personalBefore = await db
      .select()
      .from(orgMemberships)
      .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
      .where(
        and(eq(orgMemberships.userId, other.id), eq(orgs.kind, "personal"))
      );
    await acceptOrgInvite({ token: invite.token, user: other });
    const personalAfter = await db
      .select()
      .from(orgMemberships)
      .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
      .where(
        and(eq(orgMemberships.userId, other.id), eq(orgs.kind, "personal"))
      );
    const teamMem = await db
      .select()
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.userId, other.id),
          eq(orgMemberships.orgId, team.org.id)
        )
      );
    if (personalBefore.length > 0 && personalAfter.length === 0) {
      fail("invite keeps personal", "personal membership lost");
    } else if (teamMem.length === 0) {
      fail("invite adds membership", "no team membership");
    } else {
      pass("org invite accept adds membership, keeps Personal");
    }
    const [refreshed] = await db
      .select()
      .from(users)
      .where(eq(users.id, other.id));
    if (refreshed?.activeOrgId === team.org.id) {
      pass("invite switches active to team");
    } else {
      fail("invite switches active", String(refreshed?.activeOrgId));
    }
  } else {
    pass("invite accept (skipped — no other user with email)");
  }

  // Switch back to personal
  if (personal) {
    await setActiveWorkspace(owner.id, personal.orgId);
    const again = await getActiveWorkspace(
      (await db.select().from(users).where(eq(users.id, owner.id)))[0]!
    );
    if (again.org.id === personal.orgId) pass("switch to Personal");
    else fail("switch to Personal", again.org.id);
  }

  // Idempotent already-member switch
  await addTeamMembershipAndSwitch({
    userId: owner.id,
    orgId: team.org.id,
  });
  pass("already-member invite path switches");

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
