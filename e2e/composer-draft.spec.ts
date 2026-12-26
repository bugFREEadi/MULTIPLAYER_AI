import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * A draft stays in this browser until Send. It is keyed by user and session,
 * and typing it does not write session_events.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("composer-draft spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Draft!${stamp}Aa1`;
const ownerEmail = `draft.owner.${stamp}+clerk_test@example.com`;
const mateEmail = `draft.mate.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const sentence = `Draft sentence ${stamp}`;
const privateSentence = `Only the owner typed ${stamp}`;

let owner: Page;
let mate: Page;
let orgId = "";
let sessionId = "";
let ownerUserId = "";
let mateUserId = "";

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(180000);
  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [mateEmail, "Bea"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Draft",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  mate = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(mate, mateEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Draft team ${Date.now()}` }),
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
    { id: orgId, email: mateEmail }
  );
  await mate.evaluate(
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

  sessionId = await owner.evaluate(async (email) => {
    const sess = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: `Draft session ${Date.now()}`, general_access: "private" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (!sess.session?.id) throw new Error(`session ${sess.status}`);
    const id = sess.session.id as string;
    const add = await fetch(`/api/sessions/${id}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role: "co_pilot" }),
    });
    if (!add.ok) throw new Error(`add ${add.status}`);
    return id;
  }, mateEmail);

  const [ownerRow] = await sql<{ id: string }[]>`
    select id from users where clerk_id = ${clerkIds[0]}
  `;
  const [mateRow] = await sql<{ id: string }[]>`
    select id from users where clerk_id = ${clerkIds[1]}
  `;
  ownerUserId = ownerRow?.id ?? "";
  mateUserId = mateRow?.id ?? "";
  expect(ownerUserId).toBeTruthy();
  expect(mateUserId).toBeTruthy();
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

function composer(page: Page) {
  return page.locator("form.composer textarea");
}

async function userMessageCount(id: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events
    where session_id = ${id} and event_type = 'user_message'
  `;
  return Number(row?.n ?? 0);
}

async function eventCount(id: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${id}
  `;
  return Number(row?.n ?? 0);
}

async function storedDraft(page: Page, userId: string, id: string) {
  return page.evaluate(
    ({ userId: uid, sessionId: sid }) =>
      window.localStorage.getItem(`mp-composer-draft:${uid}:${sid}`),
    { userId, sessionId: id }
  );
}

test("typing survives reload and does not write an event", async () => {
  const before = await eventCount(sessionId);
  await owner.goto(`/sessions/${sessionId}`);
  const box = composer(owner);
  await expect(box).toBeEditable({ timeout: 25000 });
  await box.fill(sentence);
  await expect.poll(() => storedDraft(owner, ownerUserId, sessionId)).toBe(sentence);

  await owner.reload();
  await expect(box).toBeEditable({ timeout: 25000 });
  await expect(box).toHaveValue(sentence);
  expect(await eventCount(sessionId)).toBe(before);

  const otherId = await owner.evaluate(async () => {
    const sess = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: `Other draft ${Date.now()}`, general_access: "private" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (!sess.session?.id) throw new Error(`session ${sess.status}`);
    return sess.session.id as string;
  });
  await owner.goto(`/sessions/${otherId}`);
  const other = composer(owner);
  await expect(other).toBeEditable({ timeout: 25000 });
  await expect(other).toHaveValue("");

  await owner.goto(`/sessions/${sessionId}`);
  await expect(box).toBeEditable({ timeout: 25000 });
  await expect(box).toHaveValue(sentence);
  expect(await eventCount(sessionId)).toBe(before);
});

test("Send writes one message and the next load has an empty composer", async () => {
  const before = await userMessageCount(sessionId);
  await owner.goto(`/sessions/${sessionId}`);
  const box = composer(owner);
  await expect(box).toHaveValue(sentence, { timeout: 25000 });
  await box.press("Enter");
  await expect(box).toHaveValue("");

  await expect
    .poll(async () => {
      const res = await owner.request.get(`/api/sessions/${sessionId}/events`);
      const data = (await res.json()) as {
        events: Array<{ eventType: string; payload: { content?: string } }>;
      };
      return data.events
        .filter((event) => event.eventType === "user_message")
        .map((event) => event.payload.content);
    }, { timeout: 20000 })
    .toEqual([sentence]);

  expect(await userMessageCount(sessionId)).toBe(before + 1);
  await expect.poll(() => storedDraft(owner, ownerUserId, sessionId)).toBe(null);

  await owner.reload();
  await expect(box).toBeEditable({ timeout: 25000 });
  await expect(box).toHaveValue("");
});

test("the other person's composer on the same session stays empty", async () => {
  await owner.goto(`/sessions/${sessionId}`);
  const box = composer(owner);
  await expect(box).toBeEditable({ timeout: 25000 });
  await box.fill(privateSentence);
  await expect.poll(() => storedDraft(owner, ownerUserId, sessionId)).toBe(privateSentence);
  const before = await eventCount(sessionId);

  await sql`
    update sessions set controller_user_id = ${mateUserId}::uuid
    where id = ${sessionId}::uuid
  `;
  await mate.goto(`/sessions/${sessionId}`);
  const mateBox = composer(mate);
  await expect(mateBox).toBeEditable({ timeout: 25000 });
  await expect(mateBox).toHaveValue("");
  await expect(mate.getByText(privateSentence)).toHaveCount(0);
  const mateDrafts = await mate.evaluate((id) => {
    return Object.entries(window.localStorage)
      .filter(([key]) => key.startsWith("mp-composer-draft:") && key.endsWith(`:${id}`))
      .map(([, value]) => value);
  }, sessionId);
  expect(mateDrafts).toEqual([]);

  await sql`
    update sessions set controller_user_id = ${ownerUserId}::uuid
    where id = ${sessionId}::uuid
  `;
  expect(await eventCount(sessionId)).toBe(before);
});

test("a completed session stays blocked and does not send the draft", async () => {
  await owner.goto(`/sessions/${sessionId}`);
  const box = composer(owner);
  await expect(box).toHaveValue(privateSentence, { timeout: 25000 });
  const before = await userMessageCount(sessionId);

  const completed = await owner.request.post(`/api/sessions/${sessionId}/complete`);
  expect(completed.ok(), await completed.text()).toBeTruthy();

  await owner.reload();
  await expect(box).toBeDisabled({ timeout: 25000 });
  await expect(box).toHaveValue("");
  await expect(owner.getByText(privateSentence)).toHaveCount(0);
  expect(await storedDraft(owner, ownerUserId, sessionId)).toBe(privateSentence);

  const denied = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: privateSentence } },
  });
  expect(denied.status()).toBe(409);
  expect(await userMessageCount(sessionId)).toBe(before);

  const reopened = await owner.request.post(`/api/sessions/${sessionId}/reopen`);
  expect(reopened.ok(), await reopened.text()).toBeTruthy();
  await owner.reload();
  await expect(box).toBeEditable({ timeout: 25000 });
  await expect(box).toHaveValue(privateSentence);
  expect(await userMessageCount(sessionId)).toBe(before);
});

test("a draft longer than 20,000 characters is stored at 20,000", async () => {
  await owner.goto(`/sessions/${sessionId}`);
  const box = composer(owner);
  await expect(box).toBeEditable({ timeout: 25000 });
  const before = await userMessageCount(sessionId);
  const long = `${"a".repeat(20_000)}b`;
  await box.fill(long);
  await expect.poll(() => storedDraft(owner, ownerUserId, sessionId)).toHaveLength(20_000);

  await owner.reload();
  await expect(box).toBeEditable({ timeout: 25000 });
  await expect(box).toHaveValue("a".repeat(20_000));
  expect(await userMessageCount(sessionId)).toBe(before);
});

test("access revoked clears that session's draft", async () => {
  await sql`
    update sessions set controller_user_id = ${mateUserId}::uuid
    where id = ${sessionId}::uuid
  `;
  await mate.goto(`/sessions/${sessionId}`);
  await expect(mate.getByTestId("session-live-status")).toHaveAttribute("data-state", "live", {
    timeout: 20000,
  });
  const box = composer(mate);
  await expect(box).toBeEditable({ timeout: 25000 });
  const leaving = `Leaving draft ${stamp}`;
  await box.fill(leaving);
  await expect.poll(() => storedDraft(mate, mateUserId, sessionId)).toBe(leaving);

  const before = await eventCount(sessionId);
  const removed = await owner.request.delete(`/api/sessions/${sessionId}/members/${mateUserId}`);
  expect(removed.ok(), await removed.text()).toBeTruthy();
  await expect(mate).toHaveURL(/\/sessions\?.*removed=/, { timeout: 20000 });
  expect(await storedDraft(mate, mateUserId, sessionId)).toBeNull();
  expect(await eventCount(sessionId)).toBe(before + 1);
});

test("sign-out clears this user's draft keys", async () => {
  const otherUser = "00000000-0000-4000-8000-0000000000aa";
  await owner.goto("/sessions");
  await owner.evaluate(
    ({ ownerUserId: uid, other }) => {
      window.localStorage.setItem(`mp-composer-draft:${uid}:extra-session`, "owner extra");
      window.localStorage.setItem(`mp-composer-draft:${other}:extra-session`, "other account");
    },
    { ownerUserId, other: otherUser }
  );
  await owner.getByTestId("account-switcher").click();
  await owner.getByTestId("account-menu-sign-out").click();
  await expect(owner).toHaveURL(/sign-in/, { timeout: 20000 });
  const keys = await owner.evaluate(() =>
    Object.keys(window.localStorage).filter((key) => key.startsWith("mp-composer-draft:"))
  );
  expect(keys).toEqual([`mp-composer-draft:${otherUser}:extra-session`]);
});
