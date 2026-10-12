import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Unread is a per-user cursor. It never writes session_events or the audit CSV.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("session-unread spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Unread!${stamp}Aa1`;
const ownerEmail = `unread.owner.${stamp}+clerk_test@example.com`;
const observerEmail = `unread.observer.${stamp}+clerk_test@example.com`;
const collabEmail = `unread.collab.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];

let owner: Page;
let observer: Page;
let collab: Page;
let orgId = "";
let sessionId = "";
let messageSeq = 0;

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(180000);
  for (const [email, first] of [
    [ownerEmail, "Una"],
    [observerEmail, "Otto"],
    [collabEmail, "Cole"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Unread",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  observer = await (await browser.newContext()).newPage();
  collab = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(observer, observerEmail);
  await signInToSessions(collab, collabEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Unread team ${Date.now()}` }),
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

  sessionId = await owner.evaluate(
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
      if (!add.ok) throw new Error(`add observer ${add.status}`);
      return id;
    },
    { title: `Unread session ${stamp}`, email: observerEmail }
  );

  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: `note ${stamp}` } },
  });
  expect(posted.ok(), await posted.text()).toBeTruthy();
  const body = (await posted.json()) as { event?: { sequenceNumber?: number } };
  messageSeq = body.event?.sequenceNumber ?? 0;
  expect(messageSeq).toBeGreaterThan(0);
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function eventCount(id: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${id}
  `;
  return Number(row?.n ?? 0);
}

async function marker(userEmail: string) {
  const [row] = await sql<{ last_read_seq: number }[]>`
    select m.last_read_seq
    from session_read_markers m
    join users u on u.id = m.user_id
    where m.session_id = ${sessionId} and u.email = ${userEmail}
  `;
  return row ? Number(row.last_read_seq) : null;
}

async function unreadCount(page: Page) {
  const body = (await page.request.get("/api/sessions").then((r) => r.json())) as {
    sessions?: Array<{ id: string; unreadCount?: number }>;
  };
  return body.sessions?.find((session) => session.id === sessionId)?.unreadCount ?? 0;
}

test("a missing marker shows no unread count", async () => {
  expect(await eventCount(sessionId)).toBeGreaterThan(0);
  expect(await marker(ownerEmail)).toBeNull();
  expect(await marker(observerEmail)).toBeNull();
  expect(await unreadCount(owner)).toBe(0);
  expect(await unreadCount(observer)).toBe(0);
});

test("an Observer can mark unread without changing anyone else's view, the event log, or the audit CSV", async () => {
  const beforeEvents = await eventCount(sessionId);
  const beforeCsv = await owner.request.get(`/api/sessions/${sessionId}/audit-export`);
  expect(beforeCsv.ok()).toBeTruthy();
  const csv = await beforeCsv.text();

  const unread = await observer.request.post(`/api/sessions/${sessionId}/read-marker`, {
    data: { action: "unread", sequenceNumber: messageSeq },
  });
  expect(unread.ok(), await unread.text()).toBeTruthy();
  expect(await unread.json()).toMatchObject({ lastReadSeq: messageSeq - 1 });

  expect(await marker(observerEmail)).toBe(messageSeq - 1);
  expect(await marker(ownerEmail)).toBeNull();
  expect(await unreadCount(owner)).toBe(0);
  expect(await unreadCount(observer)).toBeGreaterThan(0);
  expect(await eventCount(sessionId)).toBe(beforeEvents);
  const afterCsv = await owner.request.get(`/api/sessions/${sessionId}/audit-export`);
  expect(await afterCsv.text()).toBe(csv);
});

test("a later event does not move a marker that was just set", async () => {
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: `later ${stamp}` } },
  });
  expect(posted.ok()).toBeTruthy();
  expect(await marker(observerEmail)).toBe(messageSeq - 1);
  expect(await marker(ownerEmail)).toBeNull();
});

test("the marker is still there after reload, and a live event does not clear it", async () => {
  await observer.goto(`/sessions/${sessionId}`);
  await expect(observer.getByRole("heading", { name: `Unread session ${stamp}` })).toBeVisible({
    timeout: 15000,
  });
  const button = observer.getByTestId(`mark-unread-${messageSeq}`);
  await expect(button).toBeAttached();
  await button.click();
  await expect(observer.getByTestId("unread-divider")).toBeVisible();

  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: `while-open ${stamp}` } },
  });
  expect(posted.ok()).toBeTruthy();
  await observer.waitForTimeout(1500);
  expect(await marker(observerEmail)).toBe(messageSeq - 1);

  await observer.reload();
  await expect(observer.getByTestId("unread-divider")).toBeVisible({ timeout: 15000 });
  expect(await marker(observerEmail)).toBe(messageSeq - 1);
});

test("a completed session can mark unread", async () => {
  const completed = await owner.request.post(`/api/sessions/${sessionId}/complete`);
  expect(completed.ok(), await completed.text()).toBeTruthy();
  const before = await eventCount(sessionId);
  const unread = await observer.request.post(`/api/sessions/${sessionId}/read-marker`, {
    data: { action: "unread", sequenceNumber: messageSeq },
  });
  expect(unread.ok(), await unread.text()).toBeTruthy();
  expect(await unread.json()).toMatchObject({ lastReadSeq: messageSeq - 1 });
  expect(await eventCount(sessionId)).toBe(before);
});

test("an external collaborator with a seat can mark unread", async () => {
  const created = await owner.request.post(
    `/api/sessions/${sessionId}/collaborator-invites`,
    { data: { email: collabEmail, role: "observer" } }
  );
  expect(created.status(), await created.text()).toBe(201);
  const invite = (await created.json()) as { invite: { token: string } };
  const accepted = await collab.request.post(
    `/api/collaborator-invites/${invite.invite.token}`
  );
  expect(accepted.ok(), await accepted.text()).toBeTruthy();
  const ownerBefore = await marker(ownerEmail);
  const unread = await collab.request.post(`/api/sessions/${sessionId}/read-marker`, {
    data: { action: "unread", sequenceNumber: messageSeq },
  });
  expect(unread.ok(), await unread.text()).toBeTruthy();
  expect(await marker(collabEmail)).toBe(messageSeq - 1);
  expect(await marker(ownerEmail)).toBe(ownerBefore);
  expect(await marker(observerEmail)).toBe(messageSeq - 1);
});

test("a guest request is rejected and the action stays hidden", async ({ browser }) => {
  const created = await owner.request.post(`/api/sessions/${sessionId}/guest-invites`, {
    data: { role: "observer" },
  });
  expect(created.status()).toBe(201);
  const invite = (await created.json()) as { invite: { token: string } };
  const context = await browser.newContext();
  const guest = await context.newPage();
  const redeemed = await guest.request.post(`/api/guest/redeem/${invite.invite.token}`);
  expect(redeemed.ok(), await redeemed.text()).toBeTruthy();
  const before = await eventCount(sessionId);
  const denied = await guest.request.post(`/api/sessions/${sessionId}/read-marker`, {
    data: { action: "unread", sequenceNumber: messageSeq },
  });
  expect(denied.status()).toBe(403);
  expect(await eventCount(sessionId)).toBe(before);
  await guest.goto(`/guest/s/${sessionId}`);
  await expect(guest.locator("[data-testid^='mark-unread-']")).toHaveCount(0);
  await context.close();
});
