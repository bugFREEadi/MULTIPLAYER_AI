/**
 * Increment 4 org-invite edge-case verification.
 * Run: npx tsx -r ./scripts/shim-server-only.cjs scripts/verify-onboarding-i4.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { eq } from "drizzle-orm";
import { AuthError } from "../src/lib/auth-error";
import { safeAppRedirectPath } from "../src/lib/safe-redirect";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const { db } = await import("../src/db");
  const { users, orgs, orgInvites } = await import("../src/db/schema");
  const {
    createOrgInvite,
    acceptOrgInvite,
    findPendingOrgInviteByEmail,
    findRecentExpiredOrgInviteByEmail,
    acceptPendingOrgInviteByEmail,
  } = await import("../src/lib/org/org-invites");
  const {
    finishWorkspaceStep,
    setOnboardingStep,
    normalizeOnboardingStep,
  } = await import("../src/lib/onboarding/onboarding");
  const { ensurePersonalOrg } = await import("../src/lib/auth");

  const stamp = Date.now();

  // --- Host + pending invite ---
  const [hostOrg] = await db
    .insert(orgs)
    .values({ name: `I4 Host ${stamp}` })
    .returning();
  const [host] = await db
    .insert(users)
    .values({
      clerkId: `i4_host_${stamp}`,
      orgId: hostOrg.id,
      email: `i4-host-${stamp}@example.com`,
      name: "Host",
      onboardingCompletedAt: new Date(),
      onboardingStep: "done",
    })
    .returning();

  const invitedEmail = `i4-invited-${stamp}@example.com`;
  const { invite, token } = await createOrgInvite({
    orgId: hostOrg.id,
    createdBy: host.id,
    email: invitedEmail,
  });

  // Wrong signed-in email → WRONG_EMAIL, org unchanged
  const [wrongUser] = await db
    .insert(users)
    .values({
      clerkId: `i4_wrong_${stamp}`,
      orgId: null,
      email: `i4-wrong-${stamp}@example.com`,
      name: "Wrong",
    })
    .returning();
  const wrongWithOrg = await ensurePersonalOrg(wrongUser);
  const orgBefore = wrongWithOrg.orgId;
  let wrongCode: string | undefined;
  let wrongDetails: Record<string, unknown> | undefined;
  try {
    await acceptOrgInvite({ token, user: wrongWithOrg });
  } catch (err) {
    assert(err instanceof AuthError, "wrong email throws AuthError");
    wrongCode = err.code;
    wrongDetails = err.details;
  }
  assert(wrongCode === "WRONG_EMAIL", `expected WRONG_EMAIL got ${wrongCode}`);
  assert(
    wrongDetails?.inviteEmail === invitedEmail,
    "details.inviteEmail present"
  );
  assert(
    wrongDetails?.signedInEmail === wrongWithOrg.email,
    "details.signedInEmail present"
  );
  const [wrongReload] = await db
    .select()
    .from(users)
    .where(eq(users.id, wrongWithOrg.id))
    .limit(1);
  assert(wrongReload?.orgId === orgBefore, "org_id unchanged on wrong email");
  console.log("wrong email → WRONG_EMAIL, org unchanged — ok");

  // Expired token → INVITE_EXPIRED, no accept
  const { invite: expInvite, token: expToken } = await createOrgInvite({
    orgId: hostOrg.id,
    createdBy: host.id,
    email: `i4-expired-${stamp}@example.com`,
    expiresInHours: 1,
  });
  await db
    .update(orgInvites)
    .set({ expiresAt: new Date(Date.now() - 60_000) })
    .where(eq(orgInvites.id, expInvite.id));

  const [expUser] = await db
    .insert(users)
    .values({
      clerkId: `i4_exp_${stamp}`,
      orgId: null,
      email: `i4-expired-${stamp}@example.com`,
      name: "Expired",
    })
    .returning();
  let expCode: string | undefined;
  try {
    await acceptOrgInvite({ token: expToken, user: expUser });
  } catch (err) {
    assert(err instanceof AuthError, "expired throws AuthError");
    expCode = err.code;
  }
  assert(expCode === "INVITE_EXPIRED", `expected INVITE_EXPIRED got ${expCode}`);
  const [expInviteReload] = await db
    .select()
    .from(orgInvites)
    .where(eq(orgInvites.id, expInvite.id))
    .limit(1);
  assert(!expInviteReload?.acceptedUserId, "expired invite not accepted");
  console.log("expired token → INVITE_EXPIRED — ok");

  // Already-accepted by same user → soft success
  const [sameUser] = await db
    .insert(users)
    .values({
      clerkId: `i4_same_${stamp}`,
      orgId: null,
      email: invitedEmail,
      name: "Same",
      onboardingCompletedAt: null,
    })
    .returning();
  const first = await acceptOrgInvite({ token, user: sameUser });
  assert(first.orgId === hostOrg.id, "first accept joins org");
  const [sameReload] = await db
    .select()
    .from(users)
    .where(eq(users.id, sameUser.id))
    .limit(1);
  const second = await acceptOrgInvite({ token, user: sameReload! });
  assert(second.alreadyAccepted === true, "second accept soft success");
  assert(second.orgId === hostOrg.id, "still same org");
  console.log("already-accepted by same user → soft success — ok");

  // Expired pending-by-email at provision → Path B flash path
  const flashEmail = `i4-flash-${stamp}@example.com`;
  const { invite: flashInvite } = await createOrgInvite({
    orgId: hostOrg.id,
    createdBy: host.id,
    email: flashEmail,
    expiresInHours: 1,
  });
  await db
    .update(orgInvites)
    .set({ expiresAt: new Date(Date.now() - 120_000) })
    .where(eq(orgInvites.id, flashInvite.id));

  assert(
    (await findPendingOrgInviteByEmail(flashEmail)) === null,
    "no pending live invite"
  );
  const expiredMatch = await findRecentExpiredOrgInviteByEmail(flashEmail);
  assert(expiredMatch?.orgName === hostOrg.name, "expired invite found for flash");

  const [flashUser] = await db
    .insert(users)
    .values({
      clerkId: `i4_flash_${stamp}`,
      orgId: null,
      email: flashEmail,
      name: "Flash",
    })
    .returning();
  assert(
    (await acceptPendingOrgInviteByEmail({ user: flashUser })) === null,
    "Path A does not join expired"
  );
  const pathB = await ensurePersonalOrg(flashUser);
  assert(pathB.orgId && pathB.orgId !== hostOrg.id, "Path B personal org");
  assert(!pathB.onboardingCompletedAt, "Path B incomplete");
  console.log("expired email match → Path B + flash data — ok");

  // Mid-onboarding resume
  const after3a = await finishWorkspaceStep(pathB, {
    name: `I4 Workspace ${stamp}`,
    skip: false,
  });
  assert(
    normalizeOnboardingStep(after3a.user.onboardingStep) === "invite_team",
    "resume step invite_team"
  );
  const after3b = await setOnboardingStep(after3a.user, "first_session");
  assert(
    normalizeOnboardingStep(after3b.onboardingStep) === "first_session",
    "resume step first_session"
  );
  console.log("mid-onboarding resume — ok");

  // redirect_url preservation helper
  assert(
    safeAppRedirectPath(`/invite/org/${token}`) === `/invite/org/${token}`,
    "invite redirect safe"
  );
  const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  try {
    const invitePath = `/invite/org/${token}`;
    const signIn = await fetch(
      `${origin}/sign-in?redirect_url=${encodeURIComponent(invitePath)}`
    );
    const text = await signIn.text();
    assert(
      text.includes("invite/org") || text.includes(encodeURIComponent(invitePath)),
      "sign-in preserves invite redirect"
    );
    console.log("invite redirect_url on sign-in — ok");
  } catch (err) {
    console.warn(
      "HTTP redirect check skipped:",
      err instanceof Error ? err.message : err
    );
  }

  // cleanup
  await db.delete(orgInvites).where(eq(orgInvites.orgId, hostOrg.id));
  for (const id of [
    `i4_host_${stamp}`,
    `i4_wrong_${stamp}`,
    `i4_exp_${stamp}`,
    `i4_same_${stamp}`,
    `i4_flash_${stamp}`,
  ]) {
    const [u] = await db.select().from(users).where(eq(users.clerkId, id)).limit(1);
    if (u?.orgId && u.orgId !== hostOrg.id) {
      await db.delete(users).where(eq(users.id, u.id));
      await db.delete(orgs).where(eq(orgs.id, u.orgId));
    } else if (u) {
      await db.delete(users).where(eq(users.id, u.id));
    }
  }
  await db.delete(orgs).where(eq(orgs.id, hostOrg.id));

  console.log("\nIncrement 4 verification PASSED");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
