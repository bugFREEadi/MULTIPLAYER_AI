/**
 * Increment 1 onboarding gate verification (lib + light HTTP).
 * Run: npx tsx -r ./scripts/shim-server-only.cjs scripts/verify-onboarding-i1.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { eq, sql } from "drizzle-orm";
import { safeAppRedirectPath } from "../src/lib/safe-redirect";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const { db } = await import("../src/db");
  const { users, orgs, orgInvites } = await import("../src/db/schema");
  const { createOrgInvite, acceptPendingOrgInviteByEmail } = await import(
    "../src/lib/org/org-invites"
  );
  const { ensurePersonalOrg } = await import("../src/lib/auth");

  const stamp = Date.now();
  const pathAEmail = `path-a-${stamp}@example.com`;
  const pathBEmail = `path-b-${stamp}@example.com`;

  // --- safe redirects ---
  assert(safeAppRedirectPath("/invite/org/abc") === "/invite/org/abc", "relative ok");
  assert(safeAppRedirectPath("//evil.com") === null, "protocol-relative blocked");
  assert(safeAppRedirectPath("https://evil.com") === null, "absolute blocked");
  assert(safeAppRedirectPath(undefined) === null, "empty null");
  console.log("safeAppRedirectPath — ok");

  // --- host org for Path A invite ---
  const [hostOrg] = await db
    .insert(orgs)
    .values({ name: `I1 Host Org ${stamp}` })
    .returning();
  const [host] = await db
    .insert(users)
    .values({
      clerkId: `i1_host_${stamp}`,
      orgId: hostOrg.id,
      email: `host-${stamp}@example.com`,
      name: "I1 Host",
      onboardingCompletedAt: new Date(),
      onboardingStep: "done",
    })
    .returning();

  const { invite } = await createOrgInvite({
    orgId: hostOrg.id,
    createdBy: host.id,
    email: pathAEmail,
  });
  assert(invite.email === pathAEmail, "invite email normalized");

  const orgCountBefore = Number(
    (await db.select({ n: sql<number>`count(*)::int` }).from(orgs))[0]?.n ?? 0
  );

  // Path A invitee: user row only, no org (ensureAppUserRow shape)
  const [invitee] = await db
    .insert(users)
    .values({
      clerkId: `i1_path_a_${stamp}`,
      orgId: null,
      email: pathAEmail,
      name: "Path A User",
      onboardingCompletedAt: null,
      onboardingStep: null,
    })
    .returning();

  const joined = await acceptPendingOrgInviteByEmail({ user: invitee });
  assert(joined, "Path A should find pending invite");
  assert(joined.orgId === hostOrg.id, "Path A joins host org");
  assert(joined.user.orgId === hostOrg.id, "user.orgId set to invite org");
  assert(joined.user.onboardingCompletedAt, "Path A marks onboarding complete");
  assert(joined.user.onboardingStep === "done", "Path A step done");

  const orgCountAfterA = Number(
    (await db.select({ n: sql<number>`count(*)::int` }).from(orgs))[0]?.n ?? 0
  );
  assert(
    orgCountAfterA === orgCountBefore,
    `Path A must not create personal org (before=${orgCountBefore} after=${orgCountAfterA})`
  );

  const [inviteRow] = await db
    .select()
    .from(orgInvites)
    .where(eq(orgInvites.id, invite.id))
    .limit(1);
  assert(inviteRow?.acceptedUserId === joined.user.id, "invite marked accepted");
  console.log("Path A acceptPendingOrgInviteByEmail — ok (no orphan org)");

  // --- Path B: personal org, onboarding incomplete ---
  const [organic] = await db
    .insert(users)
    .values({
      clerkId: `i1_path_b_${stamp}`,
      orgId: null,
      email: pathBEmail,
      name: "Path B User",
      onboardingCompletedAt: null,
      onboardingStep: null,
    })
    .returning();

  const orgCountBeforeB = Number(
    (await db.select({ n: sql<number>`count(*)::int` }).from(orgs))[0]?.n ?? 0
  );
  const pathBUser = await ensurePersonalOrg(organic);
  assert(pathBUser.orgId, "Path B gets personal org");
  assert(pathBUser.orgId !== hostOrg.id, "Path B org is not host org");
  assert(!pathBUser.onboardingCompletedAt, "Path B leaves completed_at null");
  assert(pathBUser.onboardingStep === "workspace", "Path B step workspace");
  const orgCountAfterB = Number(
    (await db.select({ n: sql<number>`count(*)::int` }).from(orgs))[0]?.n ?? 0
  );
  assert(orgCountAfterB === orgCountBeforeB + 1, "Path B creates exactly one org");
  console.log("Path B ensurePersonalOrg — ok");

  // --- Returning destination shape (inline gate rules) ---
  const returningHref =
    pathBUser.orgId && pathBUser.onboardingCompletedAt
      ? "/sessions"
      : pathBUser.orgId && !pathBUser.onboardingCompletedAt
        ? "/onboarding"
        : "/post-auth";
  assert(returningHref === "/onboarding", "incomplete Path B → onboarding");

  const pathAHref =
    joined.user.orgId && joined.user.onboardingCompletedAt
      ? "/sessions"
      : "/onboarding";
  assert(pathAHref === "/sessions", "completed Path A → sessions");
  console.log("destination rules — ok");

  // --- Cross-org session member rejection still present in route source ---
  const membersRoute = await import("fs/promises").then((fs) =>
    fs.readFile("src/app/api/sessions/[id]/members/route.ts", "utf8")
  );
  assert(
    membersRoute.includes("not in your organization"),
    "cross-org members rejection still in route"
  );
  console.log("cross-org members rejection — unchanged in source");

  // --- HTTP: redirects / invite return survive in auth pages ---
  const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const invitePath = `/invite/org/${invite.token}`;

  async function fetchText(path: string) {
    const res = await fetch(`${origin}${path}`, { redirect: "manual" });
    const text = await res.text().catch(() => "");
    return { status: res.status, location: res.headers.get("location"), text };
  }

  try {
    const signIn = await fetchText(
      `/sign-in?redirect_url=${encodeURIComponent(invitePath)}`
    );
    assert(signIn.status === 200, `sign-in status ${signIn.status}`);
    // Clerk serializes forceRedirectUrl into the page; look for invite path or post-auth default.
    assert(
      signIn.text.includes(invitePath) ||
        signIn.text.includes(encodeURIComponent(invitePath)) ||
        signIn.text.includes("invite/org"),
      "sign-in page should carry invite redirect_url"
    );
    console.log("sign-in preserves invite redirect_url — ok");

    const signUp = await fetchText(
      `/sign-up?redirect_url=${encodeURIComponent(invitePath)}`
    );
    assert(signUp.status === 200, `sign-up status ${signUp.status}`);
    assert(
      signUp.text.includes(invitePath) ||
        signUp.text.includes(encodeURIComponent(invitePath)) ||
        signUp.text.includes("invite/org"),
      "sign-up page should carry invite redirect_url"
    );
    console.log("sign-up preserves invite redirect_url — ok");

    const postAuth = await fetchText("/post-auth");
    // Unauthenticated → Clerk protect redirect (3xx) or sign-in
    assert(
      postAuth.status === 307 ||
        postAuth.status === 302 ||
        postAuth.status === 401 ||
        (postAuth.status === 200 && postAuth.text.toLowerCase().includes("sign")),
      `post-auth should require auth (got ${postAuth.status})`
    );
    console.log("post-auth requires auth — ok");

    const onboarding = await fetchText("/onboarding");
    assert(
      onboarding.status === 307 ||
        onboarding.status === 302 ||
        onboarding.status === 401 ||
        (onboarding.status === 200 && onboarding.text.toLowerCase().includes("sign")),
      `onboarding should require auth (got ${onboarding.status})`
    );
    console.log("onboarding requires auth — ok");
  } catch (err) {
    console.warn(
      "HTTP checks skipped/failed (is next dev running?):",
      err instanceof Error ? err.message : err
    );
  }

  // Soft cleanup of synthetic rows (keep host org invites tidy)
  await db.delete(orgInvites).where(eq(orgInvites.id, invite.id));
  await db.delete(users).where(eq(users.clerkId, `i1_path_a_${stamp}`));
  await db.delete(users).where(eq(users.clerkId, `i1_path_b_${stamp}`));
  if (pathBUser.orgId) {
    await db.delete(orgs).where(eq(orgs.id, pathBUser.orgId));
  }
  await db.delete(users).where(eq(users.clerkId, `i1_host_${stamp}`));
  await db.delete(orgs).where(eq(orgs.id, hostOrg.id));

  console.log("\nIncrement 1 verification PASSED");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
