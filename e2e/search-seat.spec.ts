import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * A seatless team admin can see a private session's title, and cannot search
 * its messages. Losing the seat also drops the read marker.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("search-seat spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Seat!${stamp}Aa1`;
const ownerEmail = `seat.owner.${stamp}+clerk_test@example.com`;
const adminEmail = `seat.admin.${stamp}+clerk_test@example.com`;
const memberEmail = `seat.member.${stamp}+clerk_test@example.com`;
const collabEmail = `seat.collab.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const vaultTitle = `Vault ${stamp}`;
const meadowTitle = `Meadow ${stamp}`;
const vaultWord = `vaultword${stamp}`;
const meadowWord = `meadowword${stamp}`;

let owner: Page;
let admin: Page;
let member: Page;
let collab: Page;
let orgId = "";
let vaultId = "";
let meadowId = "";
let adminUserId = "";

type Hit = { sessionId: string; snippet: string; author: string };

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(240000);
  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [adminEmail, "Aden"],
    [memberEmail, "Bea"],
    [collabEmail, "Cole"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Seat",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  admin = await (await browser.newContext()).newPage();
  member = await (await browser.newContext()).newPage();
  collab = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(admin, adminEmail);
  await signInToSessions(member, memberEmail);
  await signInToSessions(collab, collabEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Seat team ${Date.now()}` }),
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

  await join(admin, await invite(adminEmail));
  await join(member, await invite(memberEmail));

  const members = (await owner.request.get(`/api/orgs/${orgId}/members`).then((r) => r.json())) as {
    members?: Array<{ userId: string; email: string }>;
  };
  adminUserId = members.members?.find((row) => row.email === adminEmail)?.userId ?? "";
  expect(adminUserId).toBeTruthy();
  const promoted = await owner.request.patch(`/api/orgs/${orgId}/members/${adminUserId}`, {
    data: { orgRole: "admin" },
  });
  expect(promoted.ok(), await promoted.text()).toBeTruthy();

  vaultId = await owner.evaluate(async (title) => {
    const sess = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, general_access: "private" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (!sess.session?.id) throw new Error(`session ${sess.status}`);
    return sess.session.id as string;
  }, vaultTitle);

  meadowId = await owner.evaluate(async (title) => {
    const sess = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, general_access: "team" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (!sess.session?.id) throw new Error(`session ${sess.status}`);
    return sess.session.id as string;
  }, meadowTitle);

  const vaultPost = await owner.request.post(`/api/sessions/${vaultId}/events`, {
    data: { event_type: "user_message", payload: { content: `keep ${vaultWord} quiet` } },
  });
  expect(vaultPost.ok(), await vaultPost.text()).toBeTruthy();
  const meadowPost = await owner.request.post(`/api/sessions/${meadowId}/events`, {
    data: { event_type: "user_message", payload: { content: `share ${meadowWord} widely` } },
  });
  expect(meadowPost.ok(), await meadowPost.text()).toBeTruthy();
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function hits(page: Page, q: string) {
  const res = await page.request.get(`/api/sessions/search?q=${encodeURIComponent(q)}`);
  expect(res.ok(), await res.text()).toBeTruthy();
  return ((await res.json()) as { results: Hit[] }).results;
}

async function listed(page: Page, sessionId: string) {
  const res = await page.request.get("/api/sessions");
  expect(res.ok(), await res.text()).toBeTruthy();
  const body = (await res.json()) as {
    sessions: Array<{ id: string; title: string | null; unreadCount: number; access?: { source?: string } }>;
  };
  return body.sessions.find((session) => session.id === sessionId) ?? null;
}

async function eventCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events
    where session_id = ${vaultId}::uuid or session_id = ${meadowId}::uuid
  `;
  return Number(row?.n ?? 0);
}

async function markerCount(userId: string, sessionId: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_read_markers
    where user_id = ${userId}::uuid and session_id = ${sessionId}::uuid
  `;
  return Number(row?.n ?? 0);
}

test("a seatless admin gets no private hit, and a seat still does", async () => {
  const adminHits = await hits(admin, vaultWord);
  expect(adminHits.filter((hit) => hit.sessionId === vaultId)).toEqual([]);

  await admin.goto("/sessions");
  await expect(admin.getByTestId("session-row").filter({ hasText: vaultTitle })).toBeVisible({
    timeout: 15000,
  });

  const ownerHits = await hits(owner, vaultWord);
  expect(ownerHits.some((hit) => hit.sessionId === vaultId && hit.snippet.includes(vaultWord))).toBe(
    true
  );

  const created = await owner.request.post(`/api/sessions/${vaultId}/collaborator-invites`, {
    data: { email: collabEmail, role: "observer" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const invite = (await created.json()) as { invite: { token: string } };
  const accepted = await collab.request.post(`/api/collaborator-invites/${invite.invite.token}`);
  expect(accepted.ok(), await accepted.text()).toBeTruthy();
  const collabHits = await hits(collab, vaultWord);
  expect(collabHits.some((hit) => hit.sessionId === vaultId)).toBe(true);

  const outsider = await hits(member, vaultWord);
  expect(outsider.filter((hit) => hit.sessionId === vaultId)).toEqual([]);

  const shared = await hits(member, meadowWord);
  expect(shared.some((hit) => hit.sessionId === meadowId && hit.snippet.includes(meadowWord))).toBe(
    true
  );
  const sharedRow = await listed(member, meadowId);
  expect(sharedRow?.access?.source).toBe("team");
});

test("removing the seat drops the marker, the unread count, and the search hit", async () => {
  const added = await owner.request.post(`/api/sessions/${vaultId}/members`, {
    data: { email: adminEmail, role: "observer" },
  });
  expect(added.ok(), await added.text()).toBeTruthy();

  const marked = await admin.request.post(`/api/sessions/${vaultId}/read-marker`, {
    data: { action: "read" },
  });
  expect(marked.ok(), await marked.text()).toBeTruthy();
  const later = await owner.request.post(`/api/sessions/${vaultId}/events`, {
    data: { event_type: "user_message", payload: { content: `later ${vaultWord}` } },
  });
  expect(later.ok(), await later.text()).toBeTruthy();

  const whileSeated = await listed(admin, vaultId);
  expect(whileSeated?.access?.source).toBe("member");
  expect(whileSeated?.unreadCount).toBeGreaterThan(0);
  expect(await markerCount(adminUserId, vaultId)).toBe(1);
  const seatedHits = await hits(admin, vaultWord);
  expect(seatedHits.some((hit) => hit.sessionId === vaultId)).toBe(true);

  const removed = await owner.request.delete(`/api/sessions/${vaultId}/members/${adminUserId}`);
  expect(removed.ok(), await removed.text()).toBeTruthy();

  expect(await markerCount(adminUserId, vaultId)).toBe(0);
  const after = await listed(admin, vaultId);
  expect(after?.title).toBe(vaultTitle);
  expect(after?.access?.source).toBe("team_admin");
  expect(after?.unreadCount).toBe(0);
  const missed = await hits(admin, vaultWord);
  expect(missed.filter((hit) => hit.sessionId === vaultId)).toEqual([]);

  const userB = await hits(member, vaultWord);
  expect(userB.filter((hit) => hit.sessionId === vaultId)).toEqual([]);
});

test("choosing search or Unread writes no session event", async () => {
  const before = await eventCount();
  await owner.goto("/sessions");
  await expect(owner.getByTestId("event-search")).toBeVisible({ timeout: 15000 });
  await owner.getByTestId("event-search").fill(vaultWord);
  await owner.getByTestId("event-search-submit").click();
  await expect(owner.getByTestId("event-search-row").first()).toBeVisible({ timeout: 15000 });
  await owner.getByTestId("filter-unread").click();
  await expect(owner.getByTestId("filter-unread")).toBeVisible();
  expect(await eventCount()).toBe(before);
});

test("a guest search request is refused", async ({ browser }) => {
  const created = await owner.request.post(`/api/sessions/${meadowId}/guest-invites`, {
    data: { role: "observer" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const invite = (await created.json()) as { invite: { token: string } };
  const context = await browser.newContext();
  const guest = await context.newPage();
  const redeemed = await guest.request.post(`/api/guest/redeem/${invite.invite.token}`);
  expect(redeemed.ok(), await redeemed.text()).toBeTruthy();
  const denied = await guest.request.get(`/api/sessions/search?q=${encodeURIComponent(vaultWord)}`);
  expect(denied.status()).toBe(403);
  await context.close();
});
