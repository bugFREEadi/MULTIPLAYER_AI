import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Unread is a filter over the counts the sessions list already returns.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("unread-filter spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Filter!${stamp}Aa1`;
const ownerEmail = `filter.owner.${stamp}+clerk_test@example.com`;
const mateEmail = `filter.mate.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const loudTitle = `Loud ${stamp}`;
const quietTitle = `Quiet ${stamp}`;

let owner: Page;
let mate: Page;
let orgId = "";
let loudId = "";
let messageSeq = 0;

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
      lastName: "Filter",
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
      body: JSON.stringify({ name: `Unread filter ${Date.now()}` }),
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

  async function makeSession(title: string) {
    return owner.evaluate(
      async ({ title: sessionTitle, email }) => {
        const sess = await fetch("/api/sessions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: sessionTitle, general_access: "private" }),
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
      },
      { title, email: mateEmail }
    );
  }

  const quietId = await makeSession(quietTitle);
  loudId = await makeSession(loudTitle);
  for (const id of [quietId, loudId]) {
    const posted = await owner.request.post(`/api/sessions/${id}/events`, {
      data: { event_type: "user_message", payload: { content: `hello ${id.slice(0, 8)}` } },
    });
    expect(posted.ok(), await posted.text()).toBeTruthy();
    if (id === loudId) {
      const body = (await posted.json()) as { event?: { sequenceNumber?: number } };
      messageSeq = body.event?.sequenceNumber ?? 0;
    }
  }
  expect(messageSeq).toBeGreaterThan(0);
  const unread = await mate.request.post(`/api/sessions/${loudId}/read-marker`, {
    data: { action: "unread", sequenceNumber: messageSeq },
  });
  expect(unread.ok(), await unread.text()).toBeTruthy();
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function eventCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${loudId}
  `;
  return Number(row?.n ?? 0);
}

test("Unread lists the one session with events after the marker, and the click writes no events", async () => {
  const before = await eventCount();
  await mate.goto("/sessions");
  const filter = mate.getByTestId("filter-unread");
  await expect(filter).toHaveText("Unread 1", { timeout: 15000 });
  await filter.click();
  await expect(mate.getByTestId("session-row").filter({ hasText: loudTitle })).toHaveCount(1);
  await expect(mate.getByTestId("session-row").filter({ hasText: quietTitle })).toHaveCount(0);
  expect(await eventCount()).toBe(before);

  await owner.goto("/sessions");
  await expect(owner.getByTestId("filter-unread")).toHaveText("Unread 0", { timeout: 15000 });
  await owner.getByTestId("filter-unread").click();
  await expect(owner.getByText("No unread sessions.")).toBeVisible();
  await expect(owner.getByTestId("session-row").filter({ hasText: loudTitle })).toHaveCount(0);
});

test("opening the session marks it read and the Unread filter is empty", async () => {
  await mate.goto(`/sessions/${loudId}`);
  await expect(mate.getByRole("heading", { name: loudTitle })).toBeVisible({ timeout: 15000 });
  await expect
    .poll(async () => {
      const body = (await mate.request
        .get(`/api/sessions/${loudId}/read-marker`)
        .then((r) => r.json())) as { lastReadSeq?: number };
      return body.lastReadSeq ?? -1;
    })
    .toBeGreaterThanOrEqual(messageSeq);

  await mate.goto("/sessions");
  await expect(mate.getByTestId("filter-unread")).toHaveText("Unread 0", { timeout: 15000 });
  await mate.getByTestId("filter-unread").click();
  await expect(mate.getByText("No unread sessions.")).toBeVisible();
});

test("a personal workspace shows the same Unread filter", async () => {
  await owner.evaluate(async () => {
    const ws = await fetch("/api/me/workspaces").then((r) => r.json());
    const personal = (ws.workspaces ?? []).find(
      (workspace: { kind: string }) => workspace.kind === "personal"
    );
    const switched = await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: personal.orgId }),
    });
    if (!switched.ok) throw new Error(`switch ${switched.status}`);
  });
  await owner.goto("/sessions");
  await expect(owner.getByTestId("filter-unread")).toBeVisible({ timeout: 15000 });
  await expect(owner.getByTestId("filter-private")).toHaveCount(0);
});
