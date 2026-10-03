/**
 * Increment 3 first-session hint verification.
 * Run: npx tsx -r ./scripts/shim-server-only.cjs scripts/verify-onboarding-i3.ts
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
  const { users, orgs, sessions, sessionMembers } = await import(
    "../src/db/schema"
  );
  const {
    shouldShowFirstSessionHint,
    dismissFirstSessionHint,
    countUserOrgSessionMemberships,
  } = await import("../src/lib/first-session-hint");

  const stamp = Date.now();

  const [org] = await db
    .insert(orgs)
    .values({ name: `I3 Org ${stamp}` })
    .returning();

  const [user] = await db
    .insert(users)
    .values({
      clerkId: `i3_user_${stamp}`,
      orgId: org.id,
      email: `i3-${stamp}@example.com`,
      name: "I3 User",
      onboardingCompletedAt: new Date(),
      onboardingStep: "done",
      firstSessionHintDismissedAt: null,
    })
    .returning();

  const [session1] = await db
    .insert(sessions)
    .values({
      orgId: org.id,
      title: "First",
      createdBy: user.id,
      status: "active",
      visibility: "internal_only",
    })
    .returning();

  await db.insert(sessionMembers).values({
    sessionId: session1.id,
    userId: user.id,
    role: "owner",
    isGuest: false,
    isExternal: false,
  });

  assert(
    (await countUserOrgSessionMemberships(user.id, org.id)) === 1,
    "membership count = 1"
  );

  const showFirst = await shouldShowFirstSessionHint({
    user,
    sessionOrgId: org.id,
    isGuestActor: false,
    isGuestMembership: false,
    isExternalMembership: false,
  });
  assert(showFirst, "hint shows on first org session");

  // Guest actor never sees hint
  assert(
    !(await shouldShowFirstSessionHint({
      user,
      sessionOrgId: org.id,
      isGuestActor: true,
      isGuestMembership: false,
      isExternalMembership: false,
    })),
    "guest actor → no hint"
  );
  assert(
    !(await shouldShowFirstSessionHint({
      user,
      sessionOrgId: org.id,
      isGuestActor: false,
      isGuestMembership: true,
      isExternalMembership: false,
    })),
    "guest membership → no hint"
  );
  assert(
    !(await shouldShowFirstSessionHint({
      user,
      sessionOrgId: org.id,
      isGuestActor: false,
      isGuestMembership: false,
      isExternalMembership: true,
    })),
    "external membership → no hint"
  );

  // Dismiss persists
  const dismissedUser = await dismissFirstSessionHint(user.id);
  assert(dismissedUser?.firstSessionHintDismissedAt, "dismissed_at set");
  assert(
    !(await shouldShowFirstSessionHint({
      user: dismissedUser!,
      sessionOrgId: org.id,
      isGuestActor: false,
      isGuestMembership: false,
      isExternalMembership: false,
    })),
    "after dismiss → no hint"
  );

  // Clear dismiss to test second-session hide rule
  await db
    .update(users)
    .set({ firstSessionHintDismissedAt: null })
    .where(eq(users.id, user.id));
  const [freshUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  const [session2] = await db
    .insert(sessions)
    .values({
      orgId: org.id,
      title: "Second",
      createdBy: user.id,
      status: "active",
      visibility: "internal_only",
    })
    .returning();
  await db.insert(sessionMembers).values({
    sessionId: session2.id,
    userId: user.id,
    role: "owner",
    isGuest: false,
  });

  assert(
    (await countUserOrgSessionMemberships(user.id, org.id)) === 2,
    "membership count = 2"
  );
  assert(
    !(await shouldShowFirstSessionHint({
      user: freshUser!,
      sessionOrgId: org.id,
      isGuestActor: false,
      isGuestMembership: false,
      isExternalMembership: false,
    })),
    "second session → hint hidden even without dismiss"
  );
  // Also hidden on the first session once count > 1
  assert(
    !(await shouldShowFirstSessionHint({
      user: freshUser!,
      sessionOrgId: org.id,
      isGuestActor: false,
      isGuestMembership: false,
      isExternalMembership: false,
    })),
    "first session also hidden after second exists"
  );

  // Path A shape: join existing org, first membership only
  const [pathAOrg] = await db
    .insert(orgs)
    .values({ name: `I3 PathA Org ${stamp}` })
    .returning();
  const [pathA] = await db
    .insert(users)
    .values({
      clerkId: `i3_path_a_${stamp}`,
      orgId: pathAOrg.id,
      email: `i3-path-a-${stamp}@example.com`,
      name: "Path A",
      onboardingCompletedAt: new Date(),
      onboardingStep: "done",
      firstSessionHintDismissedAt: null,
    })
    .returning();
  // Org already has a session owned by someone else
  const [host] = await db
    .insert(users)
    .values({
      clerkId: `i3_host_${stamp}`,
      orgId: pathAOrg.id,
      email: `i3-host-${stamp}@example.com`,
      name: "Host",
      onboardingCompletedAt: new Date(),
      onboardingStep: "done",
    })
    .returning();
  const [existing] = await db
    .insert(sessions)
    .values({
      orgId: pathAOrg.id,
      title: "Existing",
      createdBy: host.id,
      status: "active",
      visibility: "internal_only",
    })
    .returning();
  await db.insert(sessionMembers).values({
    sessionId: existing.id,
    userId: host.id,
    role: "owner",
  });
  // Path A gets their first membership
  await db.insert(sessionMembers).values({
    sessionId: existing.id,
    userId: pathA.id,
    role: "reviewer",
    isGuest: false,
  });
  assert(
    (await countUserOrgSessionMemberships(pathA.id, pathAOrg.id)) === 1,
    "Path A has one membership"
  );
  assert(
    await shouldShowFirstSessionHint({
      user: pathA,
      sessionOrgId: pathAOrg.id,
      isGuestActor: false,
      isGuestMembership: false,
      isExternalMembership: false,
    }),
    "Path A first membership → hint shows"
  );

  // cleanup
  await db.delete(sessionMembers).where(eq(sessionMembers.sessionId, session1.id));
  await db.delete(sessionMembers).where(eq(sessionMembers.sessionId, session2.id));
  await db.delete(sessionMembers).where(eq(sessionMembers.sessionId, existing.id));
  await db.delete(sessions).where(eq(sessions.id, session1.id));
  await db.delete(sessions).where(eq(sessions.id, session2.id));
  await db.delete(sessions).where(eq(sessions.id, existing.id));
  await db.delete(users).where(eq(users.clerkId, `i3_user_${stamp}`));
  await db.delete(users).where(eq(users.clerkId, `i3_path_a_${stamp}`));
  await db.delete(users).where(eq(users.clerkId, `i3_host_${stamp}`));
  await db.delete(orgs).where(eq(orgs.id, org.id));
  await db.delete(orgs).where(eq(orgs.id, pathAOrg.id));

  console.log("Increment 3 verification PASSED");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
