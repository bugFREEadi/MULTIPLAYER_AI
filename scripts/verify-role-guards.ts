/**
 * Observer/Auditor cannot resolve checkpoints.
 * Pilot cannot invite, change roles, complete, or reopen.
 * Run: node -r ./scripts/shim-server-only.cjs --import tsx scripts/verify-role-guards.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function main() {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { orgs, sessionEvents, sessionMembers, sessions, users } = await import(
    "../src/db/schema"
  );
  const { AuthError } = await import("../src/lib/auth-error");
  const { resolveCheckpoint } = await import("../src/lib/checkpoints/checkpoints");
  const { roleAllows, assertSessionPermission } = await import("../src/lib/rbac");
  const { reopenSession } = await import("../src/lib/playbooks");
  const { assertCanChangeMemberRole } = await import("../src/lib/sessions/session-access");
  const { toAuditCsv, eventAuditSummary } = await import("../src/lib/audit-csv");

  assert(roleAllows("owner", "members.manage"), "owner can invite");
  assert(roleAllows("owner", "session.complete"), "owner can complete");
  assert(!roleAllows("pilot", "members.manage"), "pilot cannot invite");
  assert(!roleAllows("pilot", "session.complete"), "pilot cannot complete");
  assert(roleAllows("owner", "session.reopen"), "owner can reopen");
  assert(!roleAllows("pilot", "session.reopen"), "pilot cannot reopen");
  assert(!roleAllows("observer", "checkpoint.resolve"), "observer matrix is no");
  assert(!roleAllows("auditor", "checkpoint.resolve"), "auditor matrix is no");

  const pilotMembership = {
    sessionId: "00000000-0000-4000-8000-000000000001",
    userId: "00000000-0000-4000-8000-000000000002",
    role: "pilot",
    isGuest: false,
    isExternal: false,
    guestOrgName: null,
    lastSeenAt: null,
    lastActiveAt: null,
  };
  let pilotCompleteStatus = 0;
  try {
    assertSessionPermission(pilotMembership, "session.complete");
  } catch (error) {
    assert(error instanceof AuthError, "complete error type");
    pilotCompleteStatus = error.status;
  }
  assert(pilotCompleteStatus === 403, `pilot complete status ${pilotCompleteStatus}`);

  let pilotReopenStatus = 0;
  try {
    assertSessionPermission(pilotMembership, "session.reopen");
  } catch (error) {
    assert(error instanceof AuthError, "reopen error type");
    pilotReopenStatus = error.status;
  }
  assert(pilotReopenStatus === 403, `pilot reopen status ${pilotReopenStatus}`);

  let pilotInviteStatus = 0;
  try {
    assertCanChangeMemberRole(
      {
        canView: true,
        role: "pilot",
        source: "member",
        teamRole: "member",
        session: null,
        membership: pilotMembership,
        explicit: pilotMembership,
        requestAccess: false,
        notFound: false,
        orgName: "Guard",
        orgKind: "team",
      },
      "reviewer",
      "observer"
    );
  } catch (error) {
    assert(error instanceof AuthError, "role change error type");
    pilotInviteStatus = error.status;
  }
  assert(pilotInviteStatus === 403, `pilot role change status ${pilotInviteStatus}`);

  const csv = toAuditCsv([
    {
      timestamp: "2026-10-04T00:00:00.000Z",
      actor: "Ada",
      eventType: "user_message",
      summary: eventAuditSummary("user_message", { content: 'say "hi", please' }),
    },
  ]);
  assert(csv.startsWith("timestamp,actor,event_type,summary\n"), "csv header");
  assert(csv.includes('"say ""hi"", please"'), "csv quoting");

  const stamp = Date.now();
  const clerk = `guard-${stamp}`;
  const [org] = await db
    .insert(orgs)
    .values({ name: `Guard ${stamp}`, kind: "team" })
    .returning();
  const [user] = await db
    .insert(users)
    .values({
      clerkId: clerk,
      name: "Guard Observer",
      email: `${clerk}@example.com`,
      orgId: org.id,
    })
    .returning();
  const [session] = await db
    .insert(sessions)
    .values({
      orgId: org.id,
      title: `Guard ${stamp}`,
      createdBy: user.id,
      status: "active",
    })
    .returning();
  await db.insert(sessionMembers).values({
    sessionId: session.id,
    userId: user.id,
    role: "observer",
  });

  try {
    for (const requiredRole of ["observer", "auditor"] as const) {
      const [event] = await db
        .insert(sessionEvents)
        .values({
          sessionId: session.id,
          sequenceNumber: requiredRole === "observer" ? 1 : 2,
          eventType: "checkpoint_raised",
          actorId: user.id,
          actorType: "human",
          payload: {
            policy_id: null,
            required_role: requiredRole,
            trigger_type: "manual",
          },
        })
        .returning();
      let status = 0;
      try {
        await resolveCheckpoint({
          sessionId: session.id,
          checkpointEventId: event.id,
          actorId: user.id,
          actorRole: requiredRole,
          decision: "approve",
        });
      } catch (error) {
        assert(error instanceof AuthError, `${requiredRole} error type`);
        status = error.status;
      }
      assert(status === 403, `${requiredRole} resolve status ${status}`);
      const [still] = await db
        .select({ id: sessionEvents.id })
        .from(sessionEvents)
        .where(eq(sessionEvents.id, event.id));
      assert(still, `${requiredRole} checkpoint row remains`);
    }
    const rows = await db
      .select({ eventType: sessionEvents.eventType, sessionId: sessionEvents.sessionId })
      .from(sessionEvents)
      .where(eq(sessionEvents.sessionId, session.id));
    assert(
      !rows.some((row) => row.eventType === "checkpoint_resolved"),
      "no checkpoint_resolved row written"
    );

    const [owner] = await db
      .insert(users)
      .values({
        clerkId: `${clerk}-owner`,
        name: "Guard Owner",
        email: `${clerk}-owner@example.com`,
        orgId: org.id,
      })
      .returning();
    const [pilot] = await db
      .insert(users)
      .values({
        clerkId: `${clerk}-pilot`,
        name: "Guard Pilot",
        email: `${clerk}-pilot@example.com`,
        orgId: org.id,
      })
      .returning();
    await db.insert(sessionMembers).values([
      { sessionId: session.id, userId: owner.id, role: "owner" },
      { sessionId: session.id, userId: pilot.id, role: "pilot" },
    ]);
    await db
      .update(sessions)
      .set({ status: "completed" })
      .where(eq(sessions.id, session.id));

    let reopenOnCompleted = 0;
    try {
      assertSessionPermission(
        {
          sessionId: session.id,
          userId: pilot.id,
          role: "pilot",
          isGuest: false,
          isExternal: false,
          guestOrgName: null,
          lastSeenAt: null,
          lastActiveAt: null,
        },
        "session.reopen"
      );
    } catch (error) {
      assert(error instanceof AuthError, "completed reopen error type");
      reopenOnCompleted = error.status;
    }
    assert(reopenOnCompleted === 403, `pilot reopen on completed session ${reopenOnCompleted}`);
    const [stillCompleted] = await db
      .select({ status: sessions.status })
      .from(sessions)
      .where(eq(sessions.id, session.id));
    assert(stillCompleted?.status === "completed", "pilot reopen left the session completed");

    const reopened = await reopenSession({
      orgId: org.id,
      sessionId: session.id,
      actorId: owner.id,
    });
    assert(reopened.status === "active", `owner reopen status ${reopened.status}`);

    console.log("role guards ok");
  } finally {
    await db.delete(sessionEvents).where(eq(sessionEvents.sessionId, session.id));
    await db.delete(sessionMembers).where(eq(sessionMembers.sessionId, session.id));
    await db.delete(sessions).where(eq(sessions.id, session.id));
    await db.delete(users).where(eq(users.orgId, org.id));
    await db.delete(orgs).where(eq(orgs.id, org.id));
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
