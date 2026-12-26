import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Branching forks a session at one event without copying or changing the
 * parent's log. Merging records a decision in its own table only.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("branching spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Branch!${stamp}Aa1`;
const ownerEmail = `branch.owner.${stamp}+clerk_test@example.com`;
const observerEmail = `branch.observer.${stamp}+clerk_test@example.com`;
const outsiderEmail = `branch.outsider.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const parentTitle = `Trunk ${stamp}`;
const trunkWord = `trunkline${stamp}`;
const branchWord = `branchonly${stamp}`;

let owner: Page;
let observer: Page;
let outsider: Page;
let orgId = "";
let parentId = "";
let branchId = "";
let forkSeq = 0;

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(180000);
  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [observerEmail, "Oli"],
    [outsiderEmail, "Zed"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Branch",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  observer = await (await browser.newContext()).newPage();
  outsider = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(observer, observerEmail);
  await signInToSessions(outsider, outsiderEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Branch team ${Date.now()}` }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const id = created.org?.id as string;
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
    return id;
  });

  const token = await owner.evaluate(
    async ({ id, email }) => {
      const inv = await fetch(`/api/orgs/${id}/invites`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      }).then((r) => r.json());
      return inv.invite?.token as string;
    },
    { id: orgId, email: observerEmail }
  );
  await observer.evaluate(
    async ({ token: inviteToken, id }) => {
      const joined = await fetch(`/api/org-invites/${inviteToken}`, { method: "POST" });
      if (!joined.ok) throw new Error(`join ${joined.status}`);
      await fetch("/api/me/active-workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId: id }),
      });
    },
    { token, id: orgId }
  );

  parentId = await owner.evaluate(
    async ({ title, email }) => {
      const sess = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, general_access: "private" }),
      }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
      if (!sess.session?.id) throw new Error(`session ${sess.status}`);
      const id = sess.session.id as string;
      const add = await fetch(`/api/sessions/${id}/members`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role: "observer" }),
      });
      if (!add.ok) throw new Error(`add ${add.status}`);
      return id;
    },
    { title: parentTitle, email: observerEmail }
  );

  const posted = await owner.request.post(`/api/sessions/${parentId}/events`, {
    data: { event_type: "user_message", payload: { content: `${trunkWord} first` } },
  });
  expect(posted.ok(), await posted.text()).toBeTruthy();
  const events = (await (await owner.request.get(`/api/sessions/${parentId}/events`)).json()) as {
    events: Array<{ sequenceNumber: number; eventType: string }>;
  };
  forkSeq = events.events.find((e) => e.eventType === "user_message")!.sequenceNumber;
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function eventCount(id: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${id}::uuid
  `;
  return Number(row?.n ?? 0);
}

test("the Owner forks at an event; the branch starts empty and the parent log is untouched", async () => {
  const parentBefore = await eventCount(parentId);
  const res = await owner.request.post(`/api/sessions/${parentId}/branch`, {
    data: { fromSequenceNumber: forkSeq },
  });
  expect(res.status(), await res.text()).toBe(201);
  const body = (await res.json()) as {
    session: { id: string; title: string; parentSessionId: string; forkedFromEventSeq: number };
  };
  branchId = body.session.id;
  expect(body.session.parentSessionId).toBe(parentId);
  expect(body.session.forkedFromEventSeq).toBe(forkSeq);
  expect(body.session.title).toBe(`${parentTitle} (branch @ #${forkSeq})`);
  expect(await eventCount(branchId)).toBe(0);
  expect(await eventCount(parentId)).toBe(parentBefore);

  const branches = (await (await owner.request.get(`/api/sessions/${parentId}/branches`)).json()) as {
    branches: Array<{ id: string }>;
  };
  expect(branches.branches.some((b) => b.id === branchId)).toBe(true);

  const bad = await owner.request.post(`/api/sessions/${parentId}/branch`, {
    data: { fromSequenceNumber: 999999 },
  });
  expect(bad.status()).toBe(400);
});

test("a message on the branch never appears in the parent", async () => {
  const parentBefore = await eventCount(parentId);
  const posted = await owner.request.post(`/api/sessions/${branchId}/events`, {
    data: { event_type: "user_message", payload: { content: `${branchWord} here` } },
  });
  expect(posted.ok(), await posted.text()).toBeTruthy();
  await expect.poll(() => eventCount(branchId)).toBeGreaterThanOrEqual(1);
  expect(await eventCount(parentId)).toBe(parentBefore);
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events
    where session_id = ${parentId}::uuid and payload->>'content' ilike ${`%${branchWord}%`}
  `;
  expect(Number(row?.n ?? 0)).toBe(0);
});

test("an Observer cannot branch, and an outsider cannot branch or see the branch", async () => {
  const denied = await observer.request.post(`/api/sessions/${parentId}/branch`, {
    data: { fromSequenceNumber: forkSeq },
  });
  expect(denied.status()).toBe(403);
  const outsiderBranch = await outsider.request.post(`/api/sessions/${parentId}/branch`, {
    data: { fromSequenceNumber: forkSeq },
  });
  expect([403, 404]).toContain(outsiderBranch.status());
  const outsiderRead = await outsider.request.get(`/api/sessions/${branchId}`);
  expect([403, 404]).toContain(outsiderRead.status());
  // The branch has its own seat list; the parent's Observer is not on it.
  const observerRead = await observer.request.get(`/api/sessions/${branchId}`);
  expect([403, 404]).toContain(observerRead.status());
});

test("the compare page shows both sides and the merge is recorded without a session event", async () => {
  await owner.goto(`/sessions/compare?left=${parentId}&right=${branchId}`);
  await expect(owner.getByText(parentTitle).first()).toBeVisible({ timeout: 20000 });
  // The mock agent echoes each message, so the body shows twice on a side.
  await expect(owner.getByText(`${branchWord} here`).first()).toBeVisible({ timeout: 20000 });
  await expect(owner.getByText(`${trunkWord} first`).first()).toBeVisible();
  await expect(owner.locator("[data-testid='message-text'] script")).toHaveCount(0);

  const parentBefore = await eventCount(parentId);
  const branchBefore = await eventCount(branchId);
  const merged = await owner.request.post(`/api/sessions/${parentId}/merge`, {
    data: { sourceSessionId: branchId, mergeSummary: `Take the branch ${stamp}` },
  });
  expect(merged.status(), await merged.text()).toBe(201);
  const listed = (await (await owner.request.get(`/api/sessions/${parentId}/branches`)).json()) as {
    merges: Array<{ sourceSessionId: string; targetSessionId: string }>;
  };
  expect(
    listed.merges.some((m) => m.sourceSessionId === branchId && m.targetSessionId === parentId)
  ).toBe(true);
  expect(await eventCount(parentId)).toBe(parentBefore);
  expect(await eventCount(branchId)).toBe(branchBefore);

  const observerMerge = await observer.request.post(`/api/sessions/${parentId}/merge`, {
    data: { sourceSessionId: branchId, mergeSummary: "nope" },
  });
  expect(observerMerge.status()).toBe(403);
});
