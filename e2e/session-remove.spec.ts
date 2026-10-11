import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Leave, remove, and invite revoke delete the seat and close an open stream
 * immediately. Control revoke does not delete a seat.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("session-remove spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Seat!${stamp}Aa1`;
const ownerEmail = `seat.owner.${stamp}+clerk_test@example.com`;
const mateEmail = `seat.mate.${stamp}+clerk_test@example.com`;
const reviewerEmail = `seat.reviewer.${stamp}+clerk_test@example.com`;
const collabEmail = `seat.collab.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];

let owner: Page;
let mate: Page;
let reviewer: Page;
let collab: Page;
let orgId = "";
let sessionId = "";

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(180000);
  for (const [email, first] of [
    [ownerEmail, "Owen"],
    [mateEmail, "Mae"],
    [reviewerEmail, "Rev"],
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
  mate = await (await browser.newContext()).newPage();
  reviewer = await (await browser.newContext()).newPage();
  collab = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(mate, mateEmail);
  await signInToSessions(reviewer, reviewerEmail);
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

  async function join(page: Page, email: string) {
    const token = await owner.evaluate(
      async ({ id, email: address }) => {
        const inv = await fetch(`/api/orgs/${id}/invites`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: address }),
        }).then((r) => r.json());
        return inv.invite?.token as string;
      },
      { id: orgId, email }
    );
    await page.evaluate(
      async ({ token, id }) => {
        const joined = await fetch(`/api/org-invites/${token}`, { method: "POST" });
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

  await join(mate, mateEmail);
  await join(reviewer, reviewerEmail);

  sessionId = await owner.evaluate(
    async ({ title, mateAddress, reviewerAddress }) => {
      const sess = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, general_access: "private" }),
      }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
      if (!sess.session?.id) throw new Error(`session ${sess.status} ${JSON.stringify(sess)}`);
      const id = sess.session.id as string;
      for (const [email, role] of [
        [mateAddress, "co_pilot"],
        [reviewerAddress, "reviewer"],
      ] as const) {
        const add = await fetch(`/api/sessions/${id}/members`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, role }),
        });
        if (!add.ok) throw new Error(`add ${role} ${add.status}`);
      }
      return id;
    },
    { title: `Seat session ${stamp}`, mateAddress: mateEmail, reviewerAddress: reviewerEmail }
  );
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function eventTypes(id: string) {
  const rows = await sql<{ event_type: string }[]>`
    select event_type from session_events
    where session_id = ${id}
    order by sequence_number
  `;
  return rows.map((row) => row.event_type);
}

async function adminViewCount(id: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from admin_session_views where session_id = ${id}
  `;
  return Number(row?.n ?? 0);
}

async function memberCount(id: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_members where session_id = ${id}
  `;
  return Number(row?.n ?? 0);
}

async function userIdOf(page: Page, id: string, email: string) {
  const body = (await page.request.get(`/api/sessions/${id}`).then((r) => r.json())) as {
    members?: Array<{ userId: string; email: string | null; role: string }>;
  };
  const row = body.members?.find((member) => member.email === email);
  expect(row?.userId).toBeTruthy();
  return row!.userId;
}

async function armCollector(page: Page, id: string) {
  await page.evaluate(async (sessionId) => {
    const w = window as unknown as {
      __live: Array<{ event: string; data: string; t: number }>;
    };
    w.__live = [];
    const res = await fetch(`/api/sessions/${sessionId}/live`, {
      headers: { Accept: "text/event-stream" },
      credentials: "include",
    });
    if (!res.ok || !res.body) {
      w.__live.push({ event: "http", data: String(res.status), t: Date.now() });
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            w.__live.push({ event: "eof", data: "", t: Date.now() });
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          for (;;) {
            const sep = buffer.indexOf("\n\n");
            if (sep < 0) break;
            const raw = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            let eventName = "message";
            let data = "";
            for (const line of raw.split("\n")) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              else if (line.startsWith("data:")) data += line.slice(5).trim();
            }
            w.__live.push({ event: eventName, data, t: Date.now() });
          }
        }
      } catch (err) {
        w.__live.push({ event: "error", data: String(err), t: Date.now() });
      }
    })();
  }, id);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as { __live: Array<{ event: string }> }
        ).__live.some((event) => event.event === "ready")
      )
    )
    .toBe(true);
}

async function collector(page: Page) {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __live: Array<{ event: string; data: string; t: number }>;
        }
      ).__live
  );
}

test("a Reviewer cannot remove anyone", async () => {
  const mateId = await userIdOf(owner, sessionId, mateEmail);
  const before = await memberCount(sessionId);
  const denied = await reviewer.request.delete(
    `/api/sessions/${sessionId}/members/${mateId}`
  );
  expect(denied.status()).toBe(403);
  expect(await memberCount(sessionId)).toBe(before);
  expect(await adminViewCount(sessionId)).toBe(0);
});

test("the session Owner removes a Co-Pilot and the open stream stops", async () => {
  const mateId = await userIdOf(owner, sessionId, mateEmail);
  const probe = await mate.context().newPage();
  await probe.goto("/help/roles");
  await armCollector(probe, sessionId);
  const beforeEvents = await eventTypes(sessionId);
  const beforeViews = await adminViewCount(sessionId);
  const markedAt = Date.now();

  const removed = await owner.request.delete(
    `/api/sessions/${sessionId}/members/${mateId}`
  );
  expect(removed.ok(), await removed.text()).toBeTruthy();

  await expect
    .poll(
      () =>
        probe.evaluate(() =>
          (
            window as unknown as { __live: Array<{ event: string }> }
          ).__live.some((event) => event.event === "access_revoked")
        ),
      { timeout: 8000 }
    )
    .toBe(true);
  const events = await collector(probe);
  const revoked = events.find((event) => event.event === "access_revoked");
  expect(revoked).toBeTruthy();
  expect(revoked!.t - markedAt).toBeLessThan(8000);

  const types = await eventTypes(sessionId);
  expect(types.slice(beforeEvents.length)).toEqual(["member_removed"]);
  expect(await adminViewCount(sessionId)).toBe(beforeViews);

  const secret = `after-remove-${stamp}`;
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: secret } },
  });
  expect(posted.ok()).toBeTruthy();
  await probe.waitForTimeout(1500);
  const after = await collector(probe);
  expect(after.some((event) => event.data.includes(secret))).toBe(false);

  const again = await mate.request.get(`/api/sessions/${sessionId}`);
  expect(again.status()).toBe(403);
  await probe.close();
});

test("the sole session Owner cannot leave or be removed until the role is transferred", async () => {
  const freshId = await owner.evaluate(
    async ({ title, email }) => {
      const sess = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, general_access: "private" }),
      }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
      if (!sess.session?.id) throw new Error(`session ${sess.status} ${JSON.stringify(sess)}`);
      const id = sess.session.id as string;
      const add = await fetch(`/api/sessions/${id}/members`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role: "co_pilot" }),
      });
      if (!add.ok) throw new Error(`add ${add.status}`);
      return id;
    },
    { title: `Owner stay ${stamp}`, email: mateEmail }
  );
  const ownerId = await userIdOf(owner, freshId, ownerEmail);
  const members = (await owner.request.get(`/api/orgs/${orgId}/members`).then((r) => r.json())) as {
    members?: Array<{ userId: string; email: string }>;
  };
  const reviewerUserId = members.members?.find((row) => row.email === reviewerEmail)?.userId;
  expect(reviewerUserId).toBeTruthy();
  const promoted = await owner.request.patch(
    `/api/orgs/${orgId}/members/${reviewerUserId}`,
    { data: { orgRole: "admin" } }
  );
  expect(promoted.ok()).toBeTruthy();

  const leave = await owner.request.post(`/api/sessions/${freshId}/leave`);
  expect(leave.status()).toBe(409);
  expect(await leave.json()).toMatchObject({
    error: "Transfer the Owner role before leaving this session.",
  });

  const removed = await reviewer.request.delete(
    `/api/sessions/${freshId}/members/${ownerId}`
  );
  expect(removed.status()).toBe(409);
  expect(await removed.json()).toMatchObject({
    error: "The session Owner can't be removed. Transfer the Owner role first.",
  });
  expect(await memberCount(freshId)).toBe(2);

  const transferred = await owner.request.post(`/api/sessions/${freshId}/members`, {
    data: { email: mateEmail, role: "owner" },
  });
  expect(transferred.ok(), await transferred.text()).toBeTruthy();
  const before = await eventTypes(freshId);
  const beforeViews = await adminViewCount(freshId);
  const left = await owner.request.post(`/api/sessions/${freshId}/leave`);
  expect(left.ok(), await left.text()).toBeTruthy();
  const added = (await eventTypes(freshId)).slice(before.length);
  expect(added).toEqual(["member_removed"]);
  expect(await adminViewCount(freshId)).toBe(beforeViews);
  const still = await sql<{ role: string }[]>`
    select role from session_members
    where session_id = ${freshId} and user_id = ${ownerId}
  `;
  expect(still).toHaveLength(0);
});

test("revoking a redeemed guest invite closes the stream", async ({ browser }) => {
  const created = await owner.request.post(`/api/sessions/${sessionId}/guest-invites`, {
    data: { role: "observer" },
  });
  expect(created.status()).toBe(201);
  const invite = (await created.json()) as {
    invite: { id: string; token: string };
  };
  const context = await browser.newContext();
  const guest = await context.newPage();
  const redeemed = await guest.request.post(`/api/guest/redeem/${invite.invite.token}`);
  expect(redeemed.ok()).toBeTruthy();
  await guest.goto("/help/roles");
  await armCollector(guest, sessionId);
  const before = await eventTypes(sessionId);
  const beforeViews = await adminViewCount(sessionId);
  const markedAt = Date.now();

  const revokedInvite = await owner.request.delete(
    `/api/sessions/${sessionId}/guest-invites/${invite.invite.id}`
  );
  expect(revokedInvite.ok(), await revokedInvite.text()).toBeTruthy();

  await expect
    .poll(
      () =>
        guest.evaluate(() =>
          (
            window as unknown as { __live: Array<{ event: string }> }
          ).__live.some((event) => event.event === "access_revoked")
        ),
      { timeout: 8000 }
    )
    .toBe(true);
  const live = await collector(guest);
  const revoked = live.find((event) => event.event === "access_revoked");
  expect(revoked!.t - markedAt).toBeLessThan(8000);
  expect((await eventTypes(sessionId)).slice(before.length)).toEqual(["member_removed"]);
  expect(await adminViewCount(sessionId)).toBe(beforeViews);

  const secret = `after-guest-revoke-${stamp}`;
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: secret } },
  });
  expect(posted.ok()).toBeTruthy();
  await guest.waitForTimeout(1500);
  const after = await collector(guest);
  expect(after.some((event) => event.data.includes(secret))).toBe(false);

  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from guest_invites where id = ${invite.invite.id}
  `;
  expect(Number(row?.n ?? 0)).toBe(0);
  await context.close();
});

test("revoking an accepted collaborator invite removes the seat and closes the stream", async () => {
  const created = await owner.request.post(
    `/api/sessions/${sessionId}/collaborator-invites`,
    { data: { email: collabEmail, role: "observer" } }
  );
  expect(created.status(), await created.text()).toBe(201);
  const invite = (await created.json()) as { invite: { id: string; token: string } };
  const accepted = await collab.request.post(
    `/api/collaborator-invites/${invite.invite.token}`
  );
  expect(accepted.ok(), await accepted.text()).toBeTruthy();
  await collab.goto("/help/roles");
  await armCollector(collab, sessionId);
  const beforeMembers = await memberCount(sessionId);
  const beforeEvents = await eventTypes(sessionId);
  const beforeViews = await adminViewCount(sessionId);
  const markedAt = Date.now();

  const revokedInvite = await owner.request.delete(
    `/api/sessions/${sessionId}/collaborator-invites/${invite.invite.id}`
  );
  expect(revokedInvite.ok(), await revokedInvite.text()).toBeTruthy();

  await expect
    .poll(
      () =>
        collab.evaluate(() =>
          (
            window as unknown as { __live: Array<{ event: string }> }
          ).__live.some((event) => event.event === "access_revoked")
        ),
      { timeout: 8000 }
    )
    .toBe(true);
  const live = await collector(collab);
  expect(live.find((event) => event.event === "access_revoked")!.t - markedAt).toBeLessThan(
    8000
  );
  expect(await memberCount(sessionId)).toBe(beforeMembers - 1);
  expect((await eventTypes(sessionId)).slice(beforeEvents.length)).toEqual(["member_removed"]);
  expect(await adminViewCount(sessionId)).toBe(beforeViews);
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_collaborator_invites where id = ${invite.invite.id}
  `;
  expect(Number(row?.n ?? 0)).toBe(0);
  const secret = `after-collab-revoke-${stamp}`;
  await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: secret } },
  });
  await collab.waitForTimeout(1500);
  const after = await collector(collab);
  expect(after.some((event) => event.data.includes(secret))).toBe(false);
});

test("revoking an unused invite deletes the row and leaves members in place", async () => {
  const created = await owner.request.post(`/api/sessions/${sessionId}/guest-invites`, {
    data: { role: "observer" },
  });
  expect(created.ok()).toBeTruthy();
  const invite = (await created.json()) as { invite: { id: string } };
  const beforeMembers = await memberCount(sessionId);
  const before = await eventTypes(sessionId);
  const beforeViews = await adminViewCount(sessionId);
  const revokedInvite = await owner.request.delete(
    `/api/sessions/${sessionId}/guest-invites/${invite.invite.id}`
  );
  expect(revokedInvite.ok()).toBeTruthy();
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from guest_invites where id = ${invite.invite.id}
  `;
  expect(Number(row?.n ?? 0)).toBe(0);
  expect(await memberCount(sessionId)).toBe(beforeMembers);
  expect((await eventTypes(sessionId)).slice(before.length)).toEqual(["member_removed"]);
  expect(await adminViewCount(sessionId)).toBe(beforeViews);
});

test("revoking control does not delete a session seat", async () => {
  const controlSession = await owner.evaluate(
    async ({ title, email }) => {
      const sess = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, general_access: "private" }),
      }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
      if (!sess.session?.id) throw new Error(`session ${sess.status} ${JSON.stringify(sess)}`);
      const id = sess.session.id as string;
      const add = await fetch(`/api/sessions/${id}/members`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role: "co_pilot" }),
      });
      if (!add.ok) throw new Error(`add ${add.status}`);
      return id;
    },
    { title: `Control stay ${stamp}`, email: mateEmail }
  );
  const mateId = await userIdOf(owner, controlSession, mateEmail);
  const ownerId = await userIdOf(owner, controlSession, ownerEmail);
  const before = await memberCount(controlSession);
  const handed = await owner.request.post(`/api/sessions/${controlSession}/control/hand-to`, {
    data: { memberId: mateId, expectedControllerUserId: ownerId },
  });
  expect(handed.ok(), await handed.text()).toBeTruthy();
  const revoked = await owner.request.post(`/api/sessions/${controlSession}/control/revoke`, {
    data: { expectedControllerUserId: mateId },
  });
  expect(revoked.ok(), await revoked.text()).toBeTruthy();
  expect(await memberCount(controlSession)).toBe(before);
  const [seat] = await sql<{ role: string }[]>`
    select role from session_members
    where session_id = ${controlSession} and user_id = ${mateId}
  `;
  expect(seat?.role).toBe("co_pilot");
  const types = await eventTypes(controlSession);
  expect(types).not.toContain("member_removed");

  await owner.goto(`/sessions/${controlSession}`);
  const panel = owner.getByTestId("members-panel");
  await expect(panel.getByTestId("remove-session-member")).toBeVisible({ timeout: 15000 });
  await panel.getByTestId("remove-session-member").click();
  await expect(panel.getByTestId("confirm-remove-session-member")).toBeVisible();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByTestId("confirm-remove-session-member")).toHaveCount(0);
  await panel.getByTestId("leave-session").click();
  await panel.getByTestId("confirm-leave-session-button").click();
  await expect(owner.getByTestId("app-toaster")).toContainText(
    "Transfer the Owner role before leaving this session."
  );
  await expect(owner).toHaveURL(new RegExp(`/sessions/${controlSession}`));

  await mate.goto(`/sessions/${controlSession}`);
  const matePanel = mate.getByTestId("members-panel");
  await expect(matePanel.getByTestId("leave-session")).toBeVisible({ timeout: 15000 });
  await expect(matePanel.getByTestId("remove-session-member")).toHaveCount(0);
});
