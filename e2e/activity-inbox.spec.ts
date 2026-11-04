import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Activity inbox: what is waiting on me, only from sessions I can open with a
 * seat or team visibility. A seatless team admin sees none of a private
 * session's items; a guest is refused. Reading writes nothing.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("activity-inbox spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Inbox!${stamp}Aa1`;
const ownerEmail = `inbox.owner.${stamp}+clerk_test@example.com`;
const adminEmail = `inbox.admin.${stamp}+clerk_test@example.com`;
const reviewerEmail = `inbox.reviewer.${stamp}+clerk_test@example.com`;
const observerEmail = `inbox.observer.${stamp}+clerk_test@example.com`;
const memberEmail = `inbox.member.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const vaultTitle = `Vault ${stamp}`;
const secretWord = `vaultsecret${stamp}`;

let owner: Page;
let admin: Page;
let reviewer: Page;
let observer: Page;
let member: Page;
let orgId = "";
let vaultId = "";
let policyId = "";
let checkpointId = "";
let suggestionId = "";

type Inbox = {
  needsAction: Array<{ id: string; kind: string; sessionId: string; href: string; title: string; detail: string | null }>;
  unread: Array<{ id: string; sessionId: string }>;
  counts: { needsAction: number; unread: number; total: number };
};

async function inbox(page: Page): Promise<Inbox> {
  const res = await page.request.get("/api/activity");
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()) as Inbox;
}

async function eventCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${vaultId}::uuid
  `;
  return Number(row?.n ?? 0);
}

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(240000);
  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [adminEmail, "Aden"],
    [reviewerEmail, "Rae"],
    [observerEmail, "Oli"],
    [memberEmail, "Bea"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Inbox",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  admin = await (await browser.newContext()).newPage();
  reviewer = await (await browser.newContext()).newPage();
  observer = await (await browser.newContext()).newPage();
  member = await (await browser.newContext()).newPage();
  for (const [page, email] of [
    [owner, ownerEmail],
    [admin, adminEmail],
    [reviewer, reviewerEmail],
    [observer, observerEmail],
    [member, memberEmail],
  ] as const) {
    await signInToSessions(page, email);
  }

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Inbox team ${Date.now()}` }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const id = created.org?.id as string;
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
    return id;
  });

  async function invite(email: string) {
    return owner.evaluate(
      async ({ id, email: invited }) => {
        const inv = await fetch(`/api/orgs/${id}/invites`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: invited }),
        }).then((r) => r.json());
        return inv.invite?.token as string;
      },
      { id: orgId, email }
    );
  }
  async function join(page: Page, token: string) {
    await page.evaluate(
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
  }
  for (const [page, email] of [
    [admin, adminEmail],
    [reviewer, reviewerEmail],
    [observer, observerEmail],
    [member, memberEmail],
  ] as const) {
    await join(page, await invite(email));
  }

  const members = (await owner.request.get(`/api/orgs/${orgId}/members`).then((r) => r.json())) as {
    members?: Array<{ userId: string; email: string }>;
  };
  const adminUserId = members.members?.find((row) => row.email === adminEmail)?.userId ?? "";
  expect(adminUserId).toBeTruthy();
  const promoted = await owner.request.patch(`/api/orgs/${orgId}/members/${adminUserId}`, {
    data: { orgRole: "admin" },
  });
  expect(promoted.ok(), await promoted.text()).toBeTruthy();

  // A manual policy that needs a Reviewer decision.
  const policy = await owner.request.post("/api/org/checkpoint-policies", {
    data: {
      name: `Reviewer sign-off ${stamp}`,
      trigger_type: "manual",
      trigger_config: {},
      required_role: "reviewer",
    },
  });
  expect(policy.status(), await policy.text()).toBe(201);
  policyId = ((await policy.json()) as { policy: { id: string } }).policy.id;

  vaultId = await owner.evaluate(
    async ({ title, reviewerEmail: r, observerEmail: o }) => {
      const sess = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, general_access: "private" }),
      }).then(async (res) => ({ status: res.status, ...(await res.json()) }));
      if (!sess.session?.id) throw new Error(`session ${sess.status}`);
      const id = sess.session.id as string;
      for (const [email, role] of [
        [r, "reviewer"],
        [o, "observer"],
      ]) {
        const add = await fetch(`/api/sessions/${id}/members`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, role }),
        });
        if (!add.ok) throw new Error(`add ${role} ${add.status}`);
      }
      return id;
    },
    { title: vaultTitle, reviewerEmail, observerEmail }
  );

  const posted = await owner.request.post(`/api/sessions/${vaultId}/events`, {
    data: { event_type: "user_message", payload: { content: `${secretWord} stays inside` } },
  });
  expect(posted.ok(), await posted.text()).toBeTruthy();

  // Before any checkpoint: a pending checkpoint pauses new suggestions.
  const suggested = await reviewer.request.post(`/api/sessions/${vaultId}/suggestions`, {
    data: { content: `Consider ${secretWord} carefully` },
  });
  expect(suggested.status(), await suggested.text()).toBe(201);
  suggestionId = ((await suggested.json()) as { event: { id: string } }).event.id;
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

test("a reviewer-only checkpoint lands in the Reviewer's inbox and nobody else's", async () => {
  const raised = await owner.request.post(`/api/sessions/${vaultId}/checkpoints`, {
    data: { policy_id: policyId },
  });
  expect(raised.status(), await raised.text()).toBe(201);
  checkpointId = ((await raised.json()) as { event: { id: string } }).event.id;

  const rae = await inbox(reviewer);
  const row = rae.needsAction.find((r) => r.kind === "checkpoint" && r.id === checkpointId);
  expect(row).toBeTruthy();
  expect(row!.href).toBe(`/sessions/${vaultId}#event-${checkpointId}`);
  expect(JSON.stringify(rae)).not.toContain(secretWord);

  // Owner's role is owner, so a reviewer checkpoint is not theirs to resolve.
  expect((await inbox(owner)).needsAction.filter((r) => r.kind === "checkpoint")).toEqual([]);
  expect((await inbox(observer)).needsAction.filter((r) => r.kind === "checkpoint")).toEqual([]);
  // Seatless team admin: nothing from the private session.
  const aden = await inbox(admin);
  expect(aden.needsAction.filter((r) => r.sessionId === vaultId)).toEqual([]);
  expect(aden.unread.filter((r) => r.sessionId === vaultId)).toEqual([]);
  // Team member without view: nothing either.
  expect((await inbox(member)).needsAction.filter((r) => r.sessionId === vaultId)).toEqual([]);
});

test("a suggestion is for the Owner to review; an access request is for the Owner to approve", async () => {
  const asked = await member.request.post(`/api/sessions/${vaultId}/access-requests`, {
    data: { requested_role: "reviewer" },
  });
  expect(asked.status(), await asked.text()).toBe(201);

  const ada = await inbox(owner);
  const suggestion = ada.needsAction.find((r) => r.kind === "suggestion" && r.id === suggestionId);
  expect(suggestion).toBeTruthy();
  expect(suggestion!.title).toBe("Suggestion to review");
  expect(JSON.stringify(ada)).not.toContain(secretWord);
  const request = ada.needsAction.find((r) => r.kind === "access_request" && r.sessionId === vaultId);
  expect(request).toBeTruthy();
  expect(request!.detail).toContain("Bea");
  expect(ada.counts.needsAction).toBeGreaterThanOrEqual(2);

  // Reviewer and Observer cannot accept suggestions or approve requests.
  const rae = await inbox(reviewer);
  expect(rae.needsAction.filter((r) => r.kind === "suggestion" || r.kind === "access_request")).toEqual([]);
  const oli = await inbox(observer);
  expect(oli.needsAction).toEqual([]);
});

test("the page lists the rows, the sidebar shows the count, and a row deep-links to the event", async () => {
  await owner.goto("/activity");
  await expect(owner.getByTestId("activity-row-suggestion").first()).toBeVisible({ timeout: 20000 });
  await expect(owner.getByTestId("activity-row-access_request").first()).toBeVisible();
  await expect(owner.getByText(secretWord)).toHaveCount(0);
  const badge = owner.getByTestId("nav-activity-count");
  await expect(badge).toBeVisible({ timeout: 20000 });
  expect(Number(await badge.textContent())).toBeGreaterThanOrEqual(2);

  await owner.getByTestId("activity-row-suggestion").first().click();
  await expect(owner).toHaveURL(new RegExp(`/sessions/${vaultId}#event-${suggestionId}$`));
  await expect(owner.locator(`#event-${suggestionId}`)).toBeVisible({ timeout: 20000 });
});

test("resolving clears the rows; a completed session keeps unread but drops actions", async () => {
  const before = await eventCount();
  await inbox(owner);
  await inbox(reviewer);
  expect(await eventCount()).toBe(before);

  const resolved = await reviewer.request.post(
    `/api/sessions/${vaultId}/checkpoints/${checkpointId}/resolve`,
    { data: { decision: "approve" } }
  );
  expect(resolved.ok(), await resolved.text()).toBeTruthy();
  expect((await inbox(reviewer)).needsAction.filter((r) => r.kind === "checkpoint")).toEqual([]);

  const dismissed = await owner.request.post(
    `/api/sessions/${vaultId}/suggestions/${suggestionId}/dismiss`
  );
  expect(dismissed.ok(), await dismissed.text()).toBeTruthy();
  expect((await inbox(owner)).needsAction.filter((r) => r.kind === "suggestion")).toEqual([]);

  // Observer has read nothing yet: the session is unread for them, and the
  // row survives completion. The Owner's pending access request does not.
  const seeded = await observer.request.get(`/api/sessions/${vaultId}/events`);
  expect(seeded.ok()).toBeTruthy();
  const marked = await observer.request.post(`/api/sessions/${vaultId}/read-marker`, {
    data: { action: "unread", sequenceNumber: 1 },
  });
  expect(marked.ok(), await marked.text()).toBeTruthy();
  const oliBefore = await inbox(observer);
  expect(oliBefore.unread.some((r) => r.sessionId === vaultId)).toBe(true);

  const completed = await owner.request.post(`/api/sessions/${vaultId}/complete`);
  expect(completed.ok(), await completed.text()).toBeTruthy();
  const oliAfter = await inbox(observer);
  expect(oliAfter.unread.some((r) => r.sessionId === vaultId)).toBe(true);
  expect((await inbox(owner)).needsAction.filter((r) => r.sessionId === vaultId)).toEqual([]);
});

test("a guest is refused", async ({ browser }) => {
  const reopened = await owner.request.post(`/api/sessions/${vaultId}/reopen`);
  expect(reopened.ok(), await reopened.text()).toBeTruthy();
  const created = await owner.request.post(`/api/sessions/${vaultId}/guest-invites`, {
    data: { role: "observer" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const invite = (await created.json()) as { invite: { token: string } };
  const context = await browser.newContext();
  const guest = await context.newPage();
  const redeemed = await guest.request.post(`/api/guest/redeem/${invite.invite.token}`);
  expect(redeemed.ok(), await redeemed.text()).toBeTruthy();
  const denied = await guest.request.get("/api/activity");
  expect(denied.status()).toBe(403);
  await context.close();
});
