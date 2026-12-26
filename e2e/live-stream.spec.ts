import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import Redis from "ioredis";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Live stream: ready is the first event, revocation closes delivery, and
 * aborted streams release their Redis connections.
 */
test.describe.configure({ mode: "serial", timeout: 180000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("live-stream spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Live!${stamp}Aa1`;
const ownerEmail = `live.owner.${stamp}+clerk_test@example.com`;
const memberEmail = `live.member.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];

let owner: Page;
let member: Page;
let orgId = "";

async function createUser(email: string, first: string) {
  const created = await client.users.createUser({
    emailAddress: [email],
    password,
    firstName: first,
    lastName: "Live",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  clerkIds.push(created.id);
}

async function connectedClients() {
  const redis = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
  try {
    const info = await redis.info("clients");
    const match = info.match(/connected_clients:(\d+)/);
    return Number(match?.[1] ?? -1);
  } finally {
    await redis.quit();
  }
}

async function memberUserId() {
  const data = (await owner.request.get(`/api/orgs/${orgId}/members`).then((r) =>
    r.json()
  )) as { members?: Array<{ userId: string; email: string }> };
  return data.members?.find((m) => m.email === memberEmail)?.userId ?? null;
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  await createUser(ownerEmail, "Owner");
  await createUser(memberEmail, "Member");
  owner = await (await browser.newContext()).newPage();
  member = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(member, memberEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Live ${Date.now()}` }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const id = created.org?.id as string;
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
    return id;
  });
  const token = await owner.evaluate(async ({ id, email }) => {
    const inv = await fetch(`/api/orgs/${id}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    }).then((r) => r.json());
    return inv.invite?.token as string;
  }, { id: orgId, email: memberEmail });
  await member.evaluate(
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
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function privateSessionWithMember(title: string) {
  const sessionId = await owner.evaluate(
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
    { title, email: memberEmail }
  );
  await member.goto(`/sessions/${sessionId}`);
  await expect(member.getByTestId("session-live-status")).toHaveAttribute(
    "data-state",
    "live",
    { timeout: 20000 }
  );
  return sessionId;
}

async function publishAccessRevoked(sessionId: string, userId: string) {
  const redis = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
  try {
    await redis.publish(
      `session:${sessionId}`,
      JSON.stringify({
        type: "access_revoked",
        session_id: sessionId,
        target_user_id: userId,
        reason: "removed_from_org",
        org_name: "Live",
      })
    );
  } finally {
    await redis.quit();
  }
}

async function armCollector(page: Page, sessionId: string) {
  await page.evaluate(async (id) => {
    const w = window as unknown as {
      __live: Array<{ event: string; data: string }>;
    };
    w.__live = [];
    const res = await fetch(`/api/sessions/${id}/live`, {
      headers: { Accept: "text/event-stream" },
      credentials: "include",
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            w.__live.push({ event: "eof", data: "" });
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
            w.__live.push({ event: eventName, data });
          }
        }
      } catch (err) {
        w.__live.push({ event: "error", data: String(err) });
      }
    })();
  }, sessionId);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __live: Array<{ event: string }> }).__live.some(
          (e) => e.event === "ready"
        )
      )
    )
    .toBe(true);
}

async function readCollector(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { __live: Array<{ event: string; data: string }> })
        .__live
  );
}

test("aborting open streams returns Redis to its baseline", async () => {
  const sessionId = await privateSessionWithMember(`Live redis ${stamp}`);
  const baseline = await connectedClients();

  await member.evaluate(async (id) => {
    const w = window as unknown as { __stops: AbortController[] };
    w.__stops = [];
    for (let i = 0; i < 4; i++) {
      const abort = new AbortController();
      w.__stops.push(abort);
      const res = await fetch(`/api/sessions/${id}/live`, {
        headers: { Accept: "text/event-stream" },
        credentials: "include",
        signal: abort.signal,
      });
      if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
      const reader = res.body.getReader();
      void reader.read();
    }
  }, sessionId);

  await expect
    .poll(connectedClients, { timeout: 10000 })
    .toBeGreaterThanOrEqual(baseline + 4);

  await member.evaluate(() => {
    for (const abort of (window as unknown as { __stops: AbortController[] })
      .__stops) {
      abort.abort();
    }
  });

  await expect.poll(connectedClients, { timeout: 10000 }).toBe(baseline);
});

test("after ready, the next event is delivered", async () => {
  const sessionId = await privateSessionWithMember(`Live deliver ${stamp}`);
  const marker = `live-marker-${stamp}`;

  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: marker } },
  });
  expect(posted.ok()).toBeTruthy();
  await expect(member.getByText(marker).first()).toBeVisible({ timeout: 10000 });
});

test("after ready, a normal event and access_revoked are both handled", async () => {
  const sessionId = await privateSessionWithMember(`Live both ${stamp}`);
  const userId = await memberUserId();
  expect(userId).toBeTruthy();
  const marker = `live-both-${stamp}`;
  const probe = await member.context().newPage();
  await probe.goto("/sessions");
  await armCollector(probe, sessionId);

  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: marker } },
  });
  expect(posted.ok()).toBeTruthy();
  await publishAccessRevoked(sessionId, userId!);

  await expect
    .poll(() =>
      probe.evaluate(() => {
        const live = (window as unknown as { __live: Array<{ event: string }> })
          .__live;
        return (
          live.some((e) => e.event === "session_event") &&
          live.some((e) => e.event === "access_revoked")
        );
      })
    )
    .toBe(true);
  const events = await readCollector(probe);
  expect(
    events.some((e) => e.event === "session_event" && e.data.includes(marker))
  ).toBe(true);
  expect(events.some((e) => e.event === "access_revoked")).toBe(true);
  await expect(member).toHaveURL(/\/sessions\/?(\?|$)/, { timeout: 10000 });
  await probe.close();
});

test("a downgrade that removes view delivers nothing and redirects", async () => {
  const userId = await memberUserId();
  expect(userId).toBeTruthy();
  const promoted = await owner.request.patch(
    `/api/orgs/${orgId}/members/${userId}`,
    { data: { orgRole: "admin" } }
  );
  expect(promoted.ok()).toBeTruthy();

  const sessionId = await owner.evaluate(async () => {
    const sess = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: `Live downgrade ${Date.now()}`,
        general_access: "private",
      }),
    }).then((r) => r.json());
    return sess.session.id as string;
  });
  await member.goto(`/sessions/${sessionId}`);
  await expect(member.getByTestId("session-live-status")).toHaveAttribute(
    "data-state",
    "live",
    { timeout: 20000 }
  );

  const probe = await member.context().newPage();
  await probe.goto("/sessions");
  await armCollector(probe, sessionId);

  const secret = `after-downgrade-${stamp}`;
  const demoted = await owner.request.patch(
    `/api/orgs/${orgId}/members/${userId}`,
    { data: { orgRole: "member" } }
  );
  expect(demoted.ok()).toBeTruthy();
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: secret } },
  });
  expect(posted.ok()).toBeTruthy();

  await expect
    .poll(
      () =>
        probe.evaluate(() => {
          const live = (
            window as unknown as { __live: Array<{ event: string }> }
          ).__live;
          return live.some(
            (e) =>
              e.event === "access_revoked" || e.event === "eof" || e.event === "error"
          );
        }),
      { timeout: 8000 }
    )
    .toBe(true);
  const events = await readCollector(probe);
  expect(events.some((e) => e.data.includes(secret))).toBe(false);
  await expect(member).toHaveURL(/\/sessions\/?(\?|$)/, { timeout: 8000 });
  await expect(member.getByText(secret)).toHaveCount(0);
  await probe.close();
});

test("a downgrade that still allows viewing keeps the stream and updates the role", async () => {
  const sessionId = await privateSessionWithMember(`Live keep ${stamp}`);
  await expect(member.locator("header").getByText(/co pilot/i).first()).toBeVisible();

  const changed = await owner.request.post(`/api/sessions/${sessionId}/members`, {
    data: { email: memberEmail, role: "observer" },
  });
  expect(changed.ok()).toBeTruthy();

  await expect(member.locator("header").getByText(/observer/i).first()).toBeVisible({
    timeout: 10000,
  });
  await expect(member.getByTestId("session-live-status")).toHaveAttribute(
    "data-state",
    "live"
  );

  const marker = `still-viewing-${stamp}`;
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: marker } },
  });
  expect(posted.ok()).toBeTruthy();
  await expect(member.getByText(marker).first()).toBeVisible({ timeout: 10000 });
});

test("a database revocation with no publish redirects within the heartbeat", async () => {
  const sessionId = await privateSessionWithMember(`Live heartbeat ${stamp}`);
  const userId = await memberUserId();
  expect(userId).toBeTruthy();

  // Drop the seat directly. removeOrgMember is what publishes access_revoked,
  // so this leaves the open stream with only the heartbeat to notice.
  await sql`
    delete from session_members
    where session_id = ${sessionId} and user_id = ${userId!}
  `;

  await expect(member).toHaveURL(/\/sessions\/?(\?|$)/, { timeout: 15000 });
});

test("a removed member's stream receives nothing published after removal", async () => {
  const sessionId = await privateSessionWithMember(`Live silence ${stamp}`);
  const secret = `after-removal-${stamp}`;
  // A second page on the same login. The session page itself navigates away
  // on access_revoked, which would throw away a collector running there.
  const probe = await member.context().newPage();
  await probe.goto("/sessions");

  await probe.evaluate(async (id) => {
    const w = window as unknown as {
      __live: Array<{ event: string; data: string }>;
    };
    w.__live = [];
    const res = await fetch(`/api/sessions/${id}/live`, {
      headers: { Accept: "text/event-stream" },
      credentials: "include",
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            w.__live.push({ event: "eof", data: "" });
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
            w.__live.push({ event: eventName, data });
          }
        }
      } catch (err) {
        w.__live.push({ event: "error", data: String(err) });
      }
    })();
  }, sessionId);

  await expect
    .poll(() =>
      probe.evaluate(() =>
        (
          window as unknown as { __live: Array<{ event: string }> }
        ).__live.some((e) => e.event === "ready")
      )
    )
    .toBe(true);

  const userId = await memberUserId();
  const removed = await owner.request.delete(
    `/api/orgs/${orgId}/members/${userId}`
  );
  expect(removed.ok()).toBeTruthy();

  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: secret } },
  });
  expect(posted.ok()).toBeTruthy();

  await expect
    .poll(() =>
      probe.evaluate(() =>
        (
          window as unknown as { __live: Array<{ event: string }> }
        ).__live.some((e) => e.event === "eof" || e.event === "error")
      )
    )
    .toBe(true);

  const events = await probe.evaluate(
    () =>
      (window as unknown as { __live: Array<{ event: string; data: string }> })
        .__live
  );
  expect(events.some((e) => e.event === "access_revoked")).toBe(true);
  expect(events.some((e) => e.data.includes(secret))).toBe(false);
  await expect(member).toHaveURL(/\/sessions\/?(\?|$)/, { timeout: 10000 });
  await probe.close();
});
