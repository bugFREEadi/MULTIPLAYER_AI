/**
 * Live fan-out acceptance: two Redis subscribers (SSE pub/sub layer) must
 * receive every control_* event within 1500ms of the write.
 *
 * Run: node -r ./scripts/shim-server-only.cjs --import tsx scripts/verify-control-live.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

type AppUserLite = {
  id: string;
  clerkId: string;
  orgId: string | null;
  name: string | null;
  email: string | null;
  firstSessionHintDismissedAt?: null;
};

type LiveMsg = {
  session_id: string;
  event: { id: string; eventType: string; sequenceNumber: number };
};

async function main() {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { sessionMembers, sessions, users, controlRequests } = await import(
    "../src/db/schema"
  );
  const {
    takeControl,
    requestControl,
    respondControlRequest,
    revokeControl,
    setControlMode,
    getSessionControlState,
    handControlTo,
  } = await import("../src/lib/sessions/session-control");
  const {
    createRedisSubscriber,
    sessionChannel,
  } = await import("../src/lib/realtime");

  const stamp = Date.now();
  async function makeUser(label: string): Promise<AppUserLite> {
    const [u] = await db
      .insert(users)
      .values({
        clerkId: `verify-live-${label}-${stamp}`,
        name: label,
        email: `${label.toLowerCase()}-live-${stamp}@example.com`,
        orgId: null,
      })
      .returning();
    return {
      id: u.id,
      clerkId: u.clerkId,
      orgId: u.orgId,
      name: u.name,
      email: u.email,
      firstSessionHintDismissedAt: null,
    };
  }

  const owner = await makeUser("Owner");
  const coPilot = await makeUser("CoPilot");

  const existing = await db.select().from(users).limit(40);
  const orgId = existing.find((u) => u.orgId)?.orgId ?? null;
  if (orgId) {
    for (const u of [owner, coPilot]) {
      await db.update(users).set({ orgId }).where(eq(users.id, u.id));
      u.orgId = orgId;
    }
  }

  const [session] = await db
    .insert(sessions)
    .values({
      orgId,
      title: `live-control-${stamp}`,
      createdBy: owner.id,
      status: "active",
      visibility: "internal_only",
      controlMode: "request",
      controllerUserId: owner.id,
    })
    .returning();

  await db.insert(sessionMembers).values([
    { sessionId: session.id, userId: owner.id, role: "owner" },
    { sessionId: session.id, userId: coPilot.id, role: "co_pilot" },
  ]);

  const channel = sessionChannel(session.id);
  const subA = createRedisSubscriber();
  const subB = createRedisSubscriber();
  await subA.connect();
  await subB.connect();
  await subA.subscribe(channel);
  await subB.subscribe(channel);

  type Waiter = {
    type: string;
    resolve: (msg: LiveMsg) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  };
  const waitersA: Waiter[] = [];
  const waitersB: Waiter[] = [];
  const inboxA: LiveMsg[] = [];
  const inboxB: LiveMsg[] = [];

  function onMessage(inbox: LiveMsg[], waiters: Waiter[], raw: string) {
    let msg: LiveMsg;
    try {
      msg = JSON.parse(raw) as LiveMsg;
    } catch {
      return;
    }
    if (msg.session_id !== session.id) return;
    if (!msg.event?.eventType?.startsWith("control_")) return;
    inbox.push(msg);
    const idx = waiters.findIndex((w) => w.type === msg.event.eventType);
    if (idx >= 0) {
      const [w] = waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(msg);
    }
  }

  subA.on("message", (_ch, message) => onMessage(inboxA, waitersA, message));
  subB.on("message", (_ch, message) => onMessage(inboxB, waitersB, message));

  function waitFor(
    waiters: Waiter[],
    inbox: LiveMsg[],
    type: string,
    ms = 1500
  ): Promise<LiveMsg> {
    const existingMsg = inbox.find((m) => m.event.eventType === type);
    if (existingMsg) {
      inbox.splice(inbox.indexOf(existingMsg), 1);
      return Promise.resolve(existingMsg);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const i = waiters.findIndex((w) => w.type === type);
        if (i >= 0) waiters.splice(i, 1);
        reject(new Error(`timeout waiting for ${type} (${ms}ms)`));
      }, ms);
      waiters.push({ type, resolve, reject, timer });
    });
  }

  async function expectBoth(type: string, action: () => Promise<unknown>) {
    // Clear prior matching leftovers so we wait for the next one
    for (const inbox of [inboxA, inboxB]) {
      for (let i = inbox.length - 1; i >= 0; i--) {
        if (inbox[i]!.event.eventType === type) inbox.splice(i, 1);
      }
    }
    const pA = waitFor(waitersA, inboxA, type);
    const pB = waitFor(waitersB, inboxB, type);
    const t0 = Date.now();
    await action();
    await Promise.all([pA, pB]);
    const dt = Date.now() - t0;
    if (dt > 1500) {
      throw new Error(`${type} delivered in ${dt}ms (>1500)`);
    }
    console.log(`  ✓ both clients got ${type} in ${dt}ms`);
  }

  const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
  function pass(name: string) {
    results.push({ name, ok: true });
  }
  function fail(name: string, detail: string) {
    results.push({ name, ok: false, detail });
    console.error(`  ✗ ${name} — ${detail}`);
  }

  console.log(`\nSession ${session.id}`);
  console.log("Control live fan-out (two Redis SSE subscribers)\n");

  try {
    await new Promise((r) => setTimeout(r, 150));
    inboxA.length = 0;
    inboxB.length = 0;

    await expectBoth("control_requested", () =>
      requestControl({
        sessionId: session.id,
        actor: coPilot,
        actorRole: "co_pilot",
      })
    );
    pass("request → both");

    let state = await getSessionControlState(session.id, owner.id);
    const req1 = state.pendingRequests[0];
    if (!req1) throw new Error("no pending request");

    await expectBoth("control_denied", () =>
      respondControlRequest({
        sessionId: session.id,
        actor: owner,
        actorRole: "owner",
        requestId: req1.id,
        decision: "deny",
      })
    );
    pass("deny → both");

    // Clear cooldown so we can request again
    await db
      .update(controlRequests)
      .set({ resolvedAt: new Date(Date.now() - 60_000) })
      .where(eq(controlRequests.id, req1.id));

    await expectBoth("control_requested", () =>
      requestControl({
        sessionId: session.id,
        actor: coPilot,
        actorRole: "co_pilot",
      })
    );
    pass("request2 → both");

    state = await getSessionControlState(session.id, owner.id);
    const req2 = state.pendingRequests[0];
    if (!req2) throw new Error("no pending request 2");

    await expectBoth("control_granted", () =>
      respondControlRequest({
        sessionId: session.id,
        actor: owner,
        actorRole: "owner",
        requestId: req2.id,
        decision: "approve",
      })
    );
    pass("approve → both");

    await expectBoth("control_granted", () =>
      takeControl({
        sessionId: session.id,
        actor: owner,
        actorRole: "owner",
      })
    );
    pass("owner take → both");

    await expectBoth("control_mode_changed", () =>
      setControlMode({
        sessionId: session.id,
        actor: owner,
        actorRole: "owner",
        mode: "locked",
      })
    );
    pass("mode locked → both");

    await expectBoth("control_mode_changed", () =>
      setControlMode({
        sessionId: session.id,
        actor: owner,
        actorRole: "owner",
        mode: "open",
      })
    );
    pass("mode open → both");

    state = await getSessionControlState(session.id, owner.id);
    await expectBoth("control_granted", () =>
      takeControl({
        sessionId: session.id,
        actor: coPilot,
        actorRole: "co_pilot",
        expectedControllerUserId: state.controller?.userId ?? null,
      })
    );
    pass("co-pilot take (open) → both");

    state = await getSessionControlState(session.id, owner.id);
    await expectBoth("control_revoked", () =>
      revokeControl({
        sessionId: session.id,
        actor: owner,
        actorRole: "owner",
        expectedControllerUserId: state.controller?.userId ?? null,
      })
    );
    pass("revoke → both");

    void handControlTo;
  } catch (e) {
    fail("live sequence", e instanceof Error ? e.message : String(e));
  } finally {
    for (const w of [...waitersA, ...waitersB]) clearTimeout(w.timer);
    await subA.unsubscribe(channel).catch(() => undefined);
    await subB.unsubscribe(channel).catch(() => undefined);
    subA.disconnect();
    subB.disconnect();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${results.filter((r) => r.ok).length}/${results.length} live checks passed`
  );
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
