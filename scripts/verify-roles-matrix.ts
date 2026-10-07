/**
 * Spot-check 5 capability matrix rows against ROLE_CAPABILITIES + runtime helpers.
 * Run: node -r ./scripts/shim-server-only.cjs --import tsx scripts/verify-roles-matrix.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

async function main() {
  const { and, eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { sessionMembers, sessions, users } = await import("../src/db/schema");
  const { roleAllows } = await import("../src/lib/rbac");
  const {
    roleHasCapability,
    capabilityCell,
  } = await import("../src/lib/permissions");
  const {
    takeControl,
    revokeControl,
    assertIsController,
  } = await import("../src/lib/sessions/session-control");
  const { requireSessionPermission } = await import("../src/lib/rbac");

  const stamp = Date.now();
  const mk = async (label: string, role: string) => {
    const [u] = await db
      .insert(users)
      .values({
        clerkId: `roles-spot-${label}-${stamp}`,
        name: label,
        email: `${label}-${stamp}@example.com`,
      })
      .returning();
    return { ...u, role };
  };

  const owner = await mk("Owner", "owner");
  const pilot = await mk("Pilot", "pilot");
  const co = await mk("Co", "co_pilot");
  const rev = await mk("Rev", "reviewer");
  const obs = await mk("Obs", "observer");

  const [session] = await db
    .insert(sessions)
    .values({
      title: `roles-spot-${stamp}`,
      createdBy: owner.id,
      controllerUserId: owner.id,
      controlMode: "open",
      status: "active",
      visibility: "internal_only",
    })
    .returning();

  for (const u of [owner, pilot, co, rev, obs]) {
    await db.insert(sessionMembers).values({
      sessionId: session.id,
      userId: u.id,
      role: u.role,
    });
  }

  const checks: Array<{ name: string; ok: boolean; detail?: string }> = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    checks.push({ name, ok, detail });
    console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  };

  // 1) Observer suggest → RBAC forbids suggestion.write
  check(
    "Observer suggest → 403 (matrix)",
    !roleAllows("observer", "suggestion.write") &&
      !roleHasCapability("observer", "suggestion.create"),
    capabilityCell("observer", "suggestion.create").kind
  );

  // 2) Reviewer message → role allows message.send? No — not in matrix
  check(
    "Reviewer message.send → no",
    !roleAllows("reviewer", "user_message.write") &&
      !roleHasCapability("reviewer", "message.send")
  );

  // 3) Co-Pilot revoke → 403 when trying to revoke Owner
  try {
    await revokeControl({
      sessionId: session.id,
      actor: co as never,
      actorRole: "co_pilot",
      expectedControllerUserId: owner.id,
    });
    check("Co-Pilot revoke → 403", false, "succeeded unexpectedly");
  } catch (e) {
    const status = (e as { status?: number }).status;
    check("Co-Pilot revoke → 403", status === 403, `status=${status}`);
  }

  // 4) Pilot merge → allowed in RBAC
  check(
    "Pilot merge → allowed",
    roleAllows("pilot", "session.merge") &&
      roleHasCapability("pilot", "session.merge")
  );

  // 5) Auditor export → encoded as true (event log access)
  check(
    "Auditor audit.export → yes (current: event log)",
    roleHasCapability("auditor", "audit.export") &&
      capabilityCell("auditor", "audit.export").kind === "yes"
  );

  // Extra: Reviewer cannot take control at API
  try {
    await takeControl({
      sessionId: session.id,
      actor: rev as never,
      actorRole: "reviewer",
      expectedControllerUserId: owner.id,
    });
    check("Reviewer take → 403", false);
  } catch (e) {
    check(
      "Reviewer take → 403",
      (e as { status?: number }).status === 403
    );
  }

  // Observer cannot be controller for write
  try {
    await assertIsController(session.id, obs.id);
    check("Observer assertIsController → 403", false);
  } catch (e) {
    check(
      "Observer assertIsController → 403",
      (e as { status?: number }).status === 403
    );
  }

  const failed = checks.filter((c) => !c.ok);
  console.log(
    `\n${checks.length - failed.length}/${checks.length} spot-checks passed`
  );
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
