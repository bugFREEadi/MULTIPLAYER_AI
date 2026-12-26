import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Team-admin view and export log. Seatless Owner/Admin views are recorded
 * once per UTC day. Exports are one row each. The session event log is not.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("admin-access spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Admin!${stamp}Aa1`;
const ownerEmail = `ada.owner.${stamp}+clerk_test@example.com`;
const adminEmail = `ada.admin.${stamp}+clerk_test@example.com`;
const memberEmail = `ada.member.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];

let owner: Page;
let admin: Page;
let member: Page;
let orgId = "";
let sessionId = "";
let personalSessionId = "";
let baselineEvents = 0;

function utcDay(offsetDays = 0) {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + offsetDays);
  return day.toISOString().slice(0, 10);
}

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(240000);
  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [adminEmail, "Aden"],
    [memberEmail, "Mae"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Log",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  admin = await (await browser.newContext()).newPage();
  member = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(admin, adminEmail);
  await signInToSessions(member, memberEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Admin log ${Date.now()}` }),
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
    const token = await owner.evaluate(
      async ({ id, email }) => {
        const inv = await fetch(`/api/orgs/${id}/invites`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
        }).then((r) => r.json());
        return inv.invite?.token as string;
      },
      { id: orgId, email }
    );
    return token;
  }

  async function join(page: Page, token: string) {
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

  await join(admin, await invite(adminEmail));
  await join(member, await invite(memberEmail));

  const members = (await owner.request
    .get(`/api/orgs/${orgId}/members`)
    .then((r) => r.json())) as {
    members?: Array<{ userId: string; email: string }>;
  };
  const adminUserId = members.members?.find((m) => m.email === adminEmail)?.userId;
  expect(adminUserId).toBeTruthy();
  const promoted = await owner.request.patch(`/api/orgs/${orgId}/members/${adminUserId}`, {
    data: { orgRole: "admin" },
  });
  expect(promoted.ok()).toBeTruthy();

  sessionId = await owner.evaluate(
    async ({ title, email }) => {
      const sess = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, general_access: "private" }),
      }).then((r) => r.json());
      const id = sess.session.id as string;
      const add = await fetch(`/api/sessions/${id}/members`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role: "co_pilot" }),
      });
      if (!add.ok) throw new Error(`add member ${add.status}`);
      return id;
    },
    { title: `Private log ${stamp}`, email: memberEmail }
  );
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function accessRows(id: string) {
  return sql<{ action: string; viewed_on: string }[]>`
    select action, viewed_on::text as viewed_on
    from admin_session_views
    where session_id = ${id}
    order by occurred_at
  `;
}

async function eventCount(id: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${id}
  `;
  return Number(row?.n ?? 0);
}

test("a seated member and a personal workspace create no rows", async () => {
  const workspaces = (await owner.request.get("/api/me/workspaces").then((r) => r.json())) as {
    workspaces?: Array<{ orgId: string; kind: string }>;
  };
  const personalId = workspaces.workspaces?.find((w) => w.kind === "personal")?.orgId;
  expect(personalId).toBeTruthy();
  const switched = await owner.request.post("/api/me/active-workspace", {
    data: { orgId: personalId },
  });
  expect(switched.ok()).toBeTruthy();
  const created = await owner.request.post("/api/sessions", {
    data: { title: `Personal log ${stamp}`, general_access: "private" },
  });
  expect(created.ok()).toBeTruthy();
  personalSessionId = ((await created.json()) as { session: { id: string } }).session.id;
  const opened = await owner.request.get(`/api/sessions/${personalSessionId}`);
  expect(opened.ok()).toBeTruthy();
  expect(await accessRows(personalSessionId)).toHaveLength(0);
  const back = await owner.request.post("/api/me/active-workspace", {
    data: { orgId },
  });
  expect(back.ok()).toBeTruthy();

  const memberOpen = await member.request.get(`/api/sessions/${sessionId}`);
  expect(memberOpen.ok()).toBeTruthy();
  expect(await accessRows(sessionId)).toHaveLength(0);
});

test("the first view of a UTC day is logged, and the next day is logged again", async () => {
  baselineEvents = await eventCount(sessionId);
  const today = utcDay(0);
  const tomorrow = utcDay(1);

  const first = await admin.request.get(`/api/sessions/${sessionId}`);
  expect(first.ok()).toBeTruthy();
  let rows = await accessRows(sessionId);
  expect(rows.map((row) => row.action)).toEqual(["view"]);
  expect(rows[0]?.viewed_on.startsWith(today)).toBe(true);

  const second = await admin.request.get(`/api/sessions/${sessionId}`);
  expect(second.ok()).toBeTruthy();
  rows = await accessRows(sessionId);
  expect(rows).toHaveLength(1);

  const nextDay = await admin.request.get(`/api/sessions/${sessionId}`, {
    headers: { "x-admin-view-day": tomorrow },
  });
  expect(nextDay.ok()).toBeTruthy();
  rows = await accessRows(sessionId);
  expect(rows.filter((row) => row.action === "view")).toHaveLength(2);
  expect(rows.map((row) => row.viewed_on.slice(0, 10)).sort()).toEqual(
    [today, tomorrow].sort()
  );
  expect(await eventCount(sessionId)).toBe(baselineEvents);
});

test("the session list, command palette, and live re-reads create no rows", async () => {
  const before = (await accessRows(sessionId)).length;
  const list = await admin.request.get("/api/sessions");
  expect(list.ok()).toBeTruthy();
  const events = await admin.request.get(`/api/sessions/${sessionId}/events`);
  expect(events.ok()).toBeTruthy();

  await admin.goto("/sessions");
  await admin.evaluate(async (id) => {
    const ctrl = new AbortController();
    const res = await fetch(`/api/sessions/${id}/live`, {
      headers: { Accept: "text/event-stream" },
      credentials: "include",
      signal: ctrl.signal,
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        if (buf.includes("event: ready")) {
          ctrl.abort();
          break;
        }
      }
    } catch {
      /* aborted once ready */
    } finally {
      clearTimeout(timer);
    }
  }, sessionId);

  expect(await accessRows(sessionId)).toHaveLength(before);
  expect(await eventCount(sessionId)).toBe(baselineEvents);
});

test("each export is a row, and a failed log write refuses the file", async () => {
  const beforeEvents = await eventCount(sessionId);
  const first = await admin.request.get(`/api/sessions/${sessionId}/audit-export`);
  expect(first.ok()).toBeTruthy();
  expect(first.headers()["content-type"] ?? "").toContain("text/csv");
  const csv = await first.text();
  expect(csv).not.toContain("admin_session_views");
  expect((await accessRows(sessionId)).filter((row) => row.action === "export")).toHaveLength(
    1
  );

  const second = await admin.request.get(`/api/sessions/${sessionId}/audit-export`);
  expect(second.ok()).toBeTruthy();
  expect((await accessRows(sessionId)).filter((row) => row.action === "export")).toHaveLength(
    2
  );
  expect(await eventCount(sessionId)).toBe(beforeEvents);

  const exportsBefore = (await accessRows(sessionId)).filter(
    (row) => row.action === "export"
  ).length;
  const failed = await admin.request.get(`/api/sessions/${sessionId}/audit-export`, {
    headers: { "x-admin-log-fail": "1" },
  });
  expect(failed.status()).toBe(503);
  const body = (await failed.json()) as { error?: string };
  expect(body.error).toContain("Could not record this export");
  expect(failed.headers()["content-type"] ?? "").not.toContain("text/csv");
  expect(
    (await accessRows(sessionId)).filter((row) => row.action === "export")
  ).toHaveLength(exportsBefore);
  expect(await eventCount(sessionId)).toBe(baselineEvents);
});

test("the session Owner can read the log, and a member or guest cannot", async () => {
  const ownerLog = await owner.request.get(`/api/sessions/${sessionId}/admin-access`);
  expect(ownerLog.ok()).toBeTruthy();
  const ownerBody = (await ownerLog.json()) as {
    rows: Array<{ action: string; viewedOn: string; viewerName: string }>;
  };
  expect(ownerBody.rows.some((row) => row.action === "view")).toBe(true);
  expect(ownerBody.rows.some((row) => row.action === "export")).toBe(true);
  expect(ownerBody.rows[0]?.viewedOn).toBeTruthy();

  const adminLog = await admin.request.get(`/api/sessions/${sessionId}/admin-access`);
  expect(adminLog.ok()).toBeTruthy();

  const memberLog = await member.request.get(`/api/sessions/${sessionId}/admin-access`);
  expect(memberLog.status()).toBe(403);

  const token = await owner.evaluate(async (id) => {
    const inv = await fetch(`/api/sessions/${id}/guest-invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "observer" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (inv.status !== 201) throw new Error(`guest invite ${inv.status}`);
    return inv.invite.token as string;
  }, sessionId);
  const guestContext = await owner.context().browser()!.newContext();
  const guest = await guestContext.newPage();
  const redeemed = await guest.request.post(`/api/guest/redeem/${token}`);
  expect(redeemed.ok()).toBeTruthy();
  const guestLog = await guest.request.get(`/api/sessions/${sessionId}/admin-access`);
  expect(guestLog.status()).toBe(403);
  await guestContext.close();
});

test("a seatless admin is refused on message, control, checkpoint, complete, and reopen", async () => {
  const before = await eventCount(sessionId);
  const message = await admin.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: `nope-${stamp}` } },
  });
  expect(message.status()).toBe(403);

  const control = await admin.request.post(`/api/sessions/${sessionId}/control/take`, {
    data: {},
  });
  expect(control.status()).toBe(403);

  const complete = await admin.request.post(`/api/sessions/${sessionId}/complete`);
  expect(complete.status()).toBe(403);

  const reopen = await admin.request.post(`/api/sessions/${sessionId}/reopen`);
  expect(reopen.status()).toBe(403);
  expect(await eventCount(sessionId)).toBe(before);

  const [checkpoint] = await sql<{ id: string }[]>`
    insert into session_events (
      session_id, sequence_number, event_type, actor_type, payload
    ) values (
      ${sessionId},
      (select coalesce(max(sequence_number), 0) + 1 from session_events where session_id = ${sessionId}),
      'checkpoint_raised',
      'human',
      ${JSON.stringify({ required_role: "owner", policy_name: "admin-access" })}::jsonb
    )
    returning id
  `;
  const resolve = await admin.request.post(
    `/api/sessions/${sessionId}/checkpoints/${checkpoint?.id}/resolve`,
    { data: { decision: "approve" } }
  );
  expect(resolve.status()).toBe(403);
  expect(await eventCount(sessionId)).toBe(before + 1);
});

test("the session and the org audit page show the recorded access", async () => {
  const audit = await owner.request.get(`/api/orgs/${orgId}/audit`);
  expect(audit.ok()).toBeTruthy();
  const auditBody = (await audit.json()) as {
    adminAccess: Array<{ action: string; viewedOn: string; occurredAt: string }>;
  };
  expect(auditBody.adminAccess.length).toBeGreaterThan(1);
  const times = auditBody.adminAccess.map((row) => row.occurredAt);
  const sorted = [...times].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  expect(times).toEqual(sorted);

  await admin.goto(`/sessions/${sessionId}`);
  await expect(admin.getByTestId("admin-access-recorded")).toHaveText(
    "Your views and exports of this session are recorded."
  );
  await expect(admin.getByTestId("join-role")).toContainText(/observer/i);
  await expect(admin.getByTestId("team-admin-access-note")).toHaveText(
    "Team Owners and Admins can also view this session."
  );
  await expect(admin.getByTestId("workspace-admin-access")).toBeVisible();
  await expect(admin.getByTestId("workspace-admin-access-row").first()).toContainText(
    /viewed|exported/
  );

  await admin.getByTestId("share-session").click();
  await expect(admin.getByTestId("owners-admins-locked")).toHaveText(
    "Team Owners and Admins can also view this session."
  );

  await admin.goto("/help/roles");
  await expect(admin.getByTestId("admin-views-recorded")).toHaveText(
    "Team Owner and Admin views of a session are recorded."
  );

  await owner.goto(`/settings/team?org=${orgId}`);
  await expect(owner.getByTestId("org-admin-session-access-row").first()).toBeVisible({
    timeout: 20000,
  });
  await expect(owner.getByTestId("org-admin-session-access-row").first()).toContainText(
    /viewed|exported/
  );
});
