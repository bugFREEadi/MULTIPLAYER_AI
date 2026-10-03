/**
 * Part 3 — send-block bodies keep today's status codes.
 * Run: node -r ./scripts/shim-server-only.cjs --import tsx scripts/e2e-cannot-send.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const stamp = Date.now();

type Row = { name: string; ok: boolean; detail?: string };
const results: Row[] = [];
function pass(name: string, detail?: string) {
  results.push({ name, ok: true, detail });
  console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
}
function fail(name: string, detail: string) {
  results.push({ name, ok: false, detail });
  console.error(`  ✗ ${name} — ${detail}`);
}

function headers(clerkId: string) {
  return {
    "x-dev-clerk-id": clerkId,
    "x-dev-user-name": clerkId,
    "x-dev-user-email": `${clerkId}@e2e.local`,
  };
}

async function api(clerkId: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...headers(clerkId),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = { raw: text.slice(0, 180) };
  }
  return { status: res.status, json };
}

function expectBlock(
  name: string,
  res: { status: number; json: Record<string, unknown> | null },
  status: number,
  reason: string
) {
  const body = res.json;
  if (
    res.status === status &&
    body?.error === "cannot_send" &&
    body.reason === reason &&
    typeof body.message === "string" &&
    body.message.length > 0 &&
    body.meta &&
    typeof body.meta === "object"
  ) {
    pass(name, `${status} ${reason}`);
  } else {
    fail(name, `got ${res.status} ${JSON.stringify(body)}`);
  }
}

async function main() {
  if (process.env.ALLOW_DEV_AUTH !== "true") {
    console.error("ALLOW_DEV_AUTH must be true");
    process.exit(1);
  }

  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { sessions, users, orgMemberships, sessionEvents } = await import("../src/db/schema");

  const ownerClerk = `cannot-send-owner-${stamp}`;
  const otherClerk = `cannot-send-other-${stamp}`;
  const strangerClerk = `cannot-send-stranger-${stamp}`;

  const created = await api(ownerClerk, "POST", "/api/sessions", {
    title: `Cannot send ${stamp}`,
  });
  if (created.status !== 201 && created.status !== 200) {
    fail("create session", `${created.status} ${JSON.stringify(created.json)}`);
    process.exit(1);
  }
  const session = (created.json?.session ?? created.json) as { id?: string };
  const sessionId = session.id;
  if (!sessionId) {
    fail("create session", "no id");
    process.exit(1);
  }
  pass("create session", sessionId);

  const [sessionRow] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  const [owner] = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, ownerClerk))
    .limit(1);
  const otherHit = await api(otherClerk, "GET", "/api/sessions");
  if (!owner || otherHit.status >= 500) {
    fail("seed users", `owner=${Boolean(owner)} other=${otherHit.status}`);
    process.exit(1);
  }
  const [other] = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, otherClerk))
    .limit(1);
  if (!other || !sessionRow?.orgId) {
    fail("seed users", "missing other user or session org");
    process.exit(1);
  }

  await db.insert(orgMemberships).values({
    orgId: sessionRow.orgId,
    userId: other.id,
    orgRole: "member",
  }).onConflictDoNothing();

  const added = await api(ownerClerk, "POST", `/api/sessions/${sessionId}/members`, {
    email: other.email,
    role: "observer",
  });
  if (added.status !== 200 && added.status !== 201) {
    fail("add observer", `${added.status} ${JSON.stringify(added.json)}`);
  } else {
    pass("add observer");
  }

  const roleBlock = await api(otherClerk, "POST", `/api/sessions/${sessionId}/events`, {
    event_type: "user_message",
    payload: { content: "observer should not send" },
  });
  expectBlock("role_cannot_send", roleBlock, 403, "role_cannot_send");

  const streamRole = await api(otherClerk, "POST", `/api/sessions/${sessionId}/stream`, {
    prompt: "observer stream",
  });
  expectBlock("role_cannot_send stream", streamRole, 403, "role_cannot_send");

  await api(ownerClerk, "POST", `/api/sessions/${sessionId}/members`, {
    email: other.email,
    role: "pilot",
  });
  await db
    .update(sessions)
    .set({ controllerUserId: other.id })
    .where(eq(sessions.id, sessionId));

  const notCtrl = await api(ownerClerk, "POST", `/api/sessions/${sessionId}/events`, {
    event_type: "user_message",
    payload: { content: "owner is not driving" },
  });
  expectBlock("not_controller", notCtrl, 403, "not_controller");

  await db
    .update(sessions)
    .set({ controllerUserId: owner.id, status: "paused_checkpoint" })
    .where(eq(sessions.id, sessionId));

  const paused = await api(ownerClerk, "POST", `/api/sessions/${sessionId}/events`, {
    event_type: "user_message",
    payload: { content: "paused" },
  });
  expectBlock("paused_checkpoint", paused, 409, "paused_checkpoint");

  await db
    .update(sessions)
    .set({ status: "active" })
    .where(eq(sessions.id, sessionId));

  const budgetPut = await api(ownerClerk, "PUT", "/api/org/budget", {
    monthly_limit_usd: 0.01,
  });
  if (budgetPut.status !== 200) {
    fail("set budget", `${budgetPut.status} ${JSON.stringify(budgetPut.json)}`);
  } else {
    await db.insert(sessionEvents).values({
      sessionId,
      sequenceNumber: 900001,
      eventType: "agent_message",
      actorType: "agent",
      payload: { content: "spend" },
      costUsd: "5.000000",
    });
    const budget = await api(ownerClerk, "POST", `/api/sessions/${sessionId}/events`, {
      event_type: "user_message",
      payload: { content: "over budget" },
    });
    expectBlock("budget_exceeded", budget, 402, "budget_exceeded");
  }

  const stranger = await api(strangerClerk, "POST", `/api/sessions/${sessionId}/events`, {
    event_type: "user_message",
    payload: { content: "stranger" },
  });
  expectBlock("not_member", stranger, 403, "not_member");

  const getEvents = await api(strangerClerk, "GET", `/api/sessions/${sessionId}/events`);
  if (getEvents.status === 403 && getEvents.json?.error !== "cannot_send") {
    pass("GET events stays a plain 403", String(getEvents.json?.error).slice(0, 80));
  } else {
    fail("GET events stays a plain 403", `${getEvents.status} ${JSON.stringify(getEvents.json)}`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
