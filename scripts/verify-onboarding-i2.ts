/**
 * Increment 2 onboarding steps verification (lib-level).
 * Run: npx tsx -r ./scripts/shim-server-only.cjs scripts/verify-onboarding-i2.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { eq } from "drizzle-orm";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const { db } = await import("../src/db");
  const { users, orgs, sessions, sessionMembers, orgInvites } = await import(
    "../src/db/schema"
  );
  const {
    finishWorkspaceStep,
    setOnboardingStep,
    completeOnboarding,
    getCallerOrg,
  } = await import("../src/lib/onboarding/onboarding");
  const { ensurePersonalOrg } = await import("../src/lib/auth");
  const { createOrgInvite, acceptPendingOrgInviteByEmail } = await import(
    "../src/lib/org/org-invites"
  );
  const { normalizeOnboardingStep } = await import(
    "../src/lib/onboarding/onboarding-shared"
  );

  const stamp = Date.now();

  // --- Path B user ---
  const [pathB] = await db
    .insert(users)
    .values({
      clerkId: `i2_path_b_${stamp}`,
      orgId: null,
      email: `i2-path-b-${stamp}@example.com`,
      name: "I2 Path B",
      onboardingCompletedAt: null,
      onboardingStep: null,
    })
    .returning();

  const withOrg = await ensurePersonalOrg(pathB);
  assert(withOrg.orgId, "Path B has org");
  assert(!withOrg.onboardingCompletedAt, "not completed yet");
  assert(
    normalizeOnboardingStep(withOrg.onboardingStep) === "workspace",
    "starts at workspace"
  );

  // 3a rename + advance
  const after3a = await finishWorkspaceStep(withOrg, {
    name: `Acme Workspace ${stamp}`,
    skip: false,
  });
  assert(after3a.orgName === `Acme Workspace ${stamp}`, "org renamed");
  assert(
    normalizeOnboardingStep(after3a.user.onboardingStep) === "invite_team",
    "step invite_team after 3a"
  );
  assert(!after3a.user.onboardingCompletedAt, "3a must not complete");

  const orgAfterRename = await getCallerOrg(after3a.user);
  assert(orgAfterRename.name === `Acme Workspace ${stamp}`, "rename persisted");

  // Resume shape: stored step is invite_team
  const [reloaded] = await db
    .select()
    .from(users)
    .where(eq(users.id, after3a.user.id))
    .limit(1);
  assert(
    normalizeOnboardingStep(reloaded?.onboardingStep) === "invite_team",
    "resume at invite_team"
  );

  // 3b skip → first_session (invite optional)
  const after3b = await setOnboardingStep(after3a.user, "first_session");
  assert(
    normalizeOnboardingStep(after3b.onboardingStep) === "first_session",
    "step first_session"
  );
  assert(!after3b.onboardingCompletedAt, "3b must not complete");

  // Create a real invite (same API path as UI) to prove reuse
  const { invite } = await createOrgInvite({
    orgId: after3b.orgId!,
    createdBy: after3b.id,
    email: `teammate-${stamp}@example.com`,
  });
  assert(invite.email.includes("@"), "invite created");

  // Backward move blocked
  let blocked = false;
  try {
    await setOnboardingStep(after3b, "workspace");
  } catch {
    blocked = true;
  }
  assert(blocked, "cannot move onboarding backward");

  // 3c complete without session (skip path)
  const completed = await completeOnboarding(after3b);
  assert(completed.onboardingCompletedAt, "completed_at set");
  assert(completed.onboardingStep === "done", "step done");

  // Path A never needs /onboarding
  const [hostOrg] = await db
    .insert(orgs)
    .values({ name: `I2 Host ${stamp}` })
    .returning();
  const [host] = await db
    .insert(users)
    .values({
      clerkId: `i2_host_${stamp}`,
      orgId: hostOrg.id,
      email: `i2-host-${stamp}@example.com`,
      name: "Host",
      onboardingCompletedAt: new Date(),
      onboardingStep: "done",
    })
    .returning();
  const pathAEmail = `i2-path-a-${stamp}@example.com`;
  await createOrgInvite({
    orgId: hostOrg.id,
    createdBy: host.id,
    email: pathAEmail,
  });
  const [pathA] = await db
    .insert(users)
    .values({
      clerkId: `i2_path_a_${stamp}`,
      orgId: null,
      email: pathAEmail,
      name: "Path A",
      onboardingCompletedAt: null,
      onboardingStep: null,
    })
    .returning();
  const joined = await acceptPendingOrgInviteByEmail({ user: pathA });
  assert(joined?.user.onboardingCompletedAt, "Path A completed via invite");
  assert(joined?.user.orgId === hostOrg.id, "Path A in host org");
  assert(
    normalizeOnboardingStep(joined?.user.onboardingStep) === "done",
    "Path A step done — never workspace flow"
  );

  // Session create + complete path (separate Path B2)
  const [pathB2] = await db
    .insert(users)
    .values({
      clerkId: `i2_path_b2_${stamp}`,
      orgId: null,
      email: `i2-path-b2-${stamp}@example.com`,
      name: "I2 Path B2",
      onboardingCompletedAt: null,
      onboardingStep: "first_session",
    })
    .returning();
  const b2 = await ensurePersonalOrg(pathB2);
  const [session] = await db
    .insert(sessions)
    .values({
      orgId: b2.orgId,
      title: "Onboarding first session",
      sessionTemplate: "incident_response",
      createdBy: b2.id,
      status: "active",
      visibility: "internal_only",
    })
    .returning();
  await db.insert(sessionMembers).values({
    sessionId: session.id,
    userId: b2.id,
    role: "owner",
  });
  const b2Done = await completeOnboarding(b2);
  assert(b2Done.onboardingCompletedAt, "session path marks complete");

  // cleanup
  await db.delete(sessionMembers).where(eq(sessionMembers.sessionId, session.id));
  await db.delete(sessions).where(eq(sessions.id, session.id));
  await db.delete(orgInvites).where(eq(orgInvites.orgId, withOrg.orgId!));
  await db.delete(orgInvites).where(eq(orgInvites.orgId, hostOrg.id));
  await db.delete(users).where(eq(users.clerkId, `i2_path_b_${stamp}`));
  await db.delete(users).where(eq(users.clerkId, `i2_path_b2_${stamp}`));
  await db.delete(users).where(eq(users.clerkId, `i2_path_a_${stamp}`));
  await db.delete(users).where(eq(users.clerkId, `i2_host_${stamp}`));
  if (withOrg.orgId) await db.delete(orgs).where(eq(orgs.id, withOrg.orgId));
  if (b2.orgId) await db.delete(orgs).where(eq(orgs.id, b2.orgId));
  await db.delete(orgs).where(eq(orgs.id, hostOrg.id));

  console.log("Increment 2 verification PASSED");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
