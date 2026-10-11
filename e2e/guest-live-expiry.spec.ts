import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * An open guest live stream re-checks the invite on each read and arms a
 * timer for expires_at. Expiry and deletion close the stream without a
 * published access signal.
 */
test.describe.configure({ mode: "serial", timeout: 180000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("guest-live-expiry spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Guest!${stamp}Aa1`;
const ownerEmail = `guest.live.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];

let owner: Page;

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  const created = await client.users.createUser({
    emailAddress: [ownerEmail],
    password,
    firstName: "Owner",
    lastName: "Guest",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  clerkIds.push(created.id);
  owner = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function guestSession() {
  const created = await owner.evaluate(async () => {
    const sess = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: `Guest live ${Date.now()}`,
        general_access: "private",
      }),
    }).then((r) => r.json());
    const id = sess.session.id as string;
    const inv = await fetch(`/api/sessions/${id}/guest-invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "observer" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    return {
      sessionId: id,
      token: inv.invite?.token as string,
      inviteId: inv.invite?.id as string,
      status: inv.status as number,
      error: inv.error as string | undefined,
    };
  });
  expect(created.status, created.error).toBe(201);
  return created;
}

async function redeemGuest(browser: Browser, token: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const redeemed = await page.request.post(`/api/guest/redeem/${token}`);
  expect(redeemed.ok(), `redeem ${redeemed.status()}`).toBeTruthy();
  return { context, page };
}

async function armCollector(page: Page, sessionId: string) {
  await page.evaluate(async (id) => {
    const w = window as unknown as {
      __live: Array<{ event: string; data: string; t: number }>;
    };
    w.__live = [];
    const res = await fetch(`/api/sessions/${id}/live`, {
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
  }, sessionId);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as { __live: Array<{ event: string }> }
        ).__live.some((e) => e.event === "ready")
      )
    )
    .toBe(true);
}

async function readCollector(page: Page) {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __live: Array<{ event: string; data: string; t: number }>;
        }
      ).__live
  );
}

test("expires_at in the past, nothing published, closes within the heartbeat", async ({
  browser,
}) => {
  const { sessionId, token, inviteId } = await guestSession();
  const { context, page } = await redeemGuest(browser, token);
  await page.goto(`/guest/s/${sessionId}`);
  await armCollector(page, sessionId);

  const secret = `after-guest-expiry-${stamp}-${inviteId.slice(0, 8)}`;
  const markedAt = Date.now();
  await sql`
    update guest_invites
    set expires_at = now() - interval '1 minute'
    where id = ${inviteId}
  `;
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: secret } },
  });
  expect(posted.ok()).toBeTruthy();

  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (
            window as unknown as { __live: Array<{ event: string }> }
          ).__live.some((e) => e.event === "access_revoked")
        ),
      { timeout: 12000 }
    )
    .toBe(true);

  const events = await readCollector(page);
  const revoked = events.find((e) => e.event === "access_revoked");
  expect(revoked).toBeTruthy();
  expect(revoked!.data).toContain("guest_expired");
  expect(revoked!.t - markedAt).toBeLessThanOrEqual(12000);
  expect(events.some((e) => e.data.includes(secret))).toBe(false);
  await context.close();
});

test("a 5s invite closes within 2s of expires_at", async ({ browser }) => {
  const { sessionId, token, inviteId } = await guestSession();
  const { context, page } = await redeemGuest(browser, token);
  await page.goto(`/guest/s/${sessionId}`);
  const expiresAt = new Date(Date.now() + 5000);
  await sql`
    update guest_invites
    set expires_at = ${expiresAt}
    where id = ${inviteId}
  `;
  await armCollector(page, sessionId);

  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (
            window as unknown as { __live: Array<{ event: string }> }
          ).__live.some((e) => e.event === "access_revoked")
        ),
      { timeout: 12000 }
    )
    .toBe(true);

  const events = await readCollector(page);
  const revoked = events.find((e) => e.event === "access_revoked");
  expect(revoked).toBeTruthy();
  expect(revoked!.data).toContain("guest_expired");
  const delta = revoked!.t - expiresAt.getTime();
  expect(delta).toBeLessThanOrEqual(2000);
  expect(delta).toBeGreaterThanOrEqual(-500);
  await context.close();
});

test("a deleted invite row closes the stream", async ({ browser }) => {
  const { sessionId, token, inviteId } = await guestSession();
  const { context, page } = await redeemGuest(browser, token);
  await page.goto(`/guest/s/${sessionId}`);
  await armCollector(page, sessionId);

  const secret = `after-guest-delete-${stamp}-${inviteId.slice(0, 8)}`;
  await sql`delete from guest_invites where id = ${inviteId}`;
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: secret } },
  });
  expect(posted.ok()).toBeTruthy();

  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (
            window as unknown as { __live: Array<{ event: string }> }
          ).__live.some((e) => e.event === "access_revoked")
        ),
      { timeout: 12000 }
    )
    .toBe(true);

  const events = await readCollector(page);
  expect(events.some((e) => e.event === "access_revoked")).toBe(true);
  expect(events.some((e) => e.data.includes(secret))).toBe(false);
  await context.close();
});

test("an unexpired guest keeps receiving events", async ({ browser }) => {
  const { sessionId, token } = await guestSession();
  const { context, page } = await redeemGuest(browser, token);
  await page.goto(`/guest/s/${sessionId}`);
  await armCollector(page, sessionId);

  const first = `guest-still-open-${stamp}-a`;
  const second = `guest-still-open-${stamp}-b`;
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: first } },
  });
  expect(posted.ok()).toBeTruthy();
  await expect
    .poll(() =>
      page.evaluate(
        (marker) =>
          (
            window as unknown as { __live: Array<{ event: string; data: string }> }
          ).__live.some((e) => e.event === "session_event" && e.data.includes(marker)),
        first
      )
    )
    .toBe(true);

  const postedAgain = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: second } },
  });
  expect(postedAgain.ok()).toBeTruthy();
  await expect
    .poll(() =>
      page.evaluate(
        (marker) =>
          (
            window as unknown as { __live: Array<{ event: string; data: string }> }
          ).__live.some((e) => e.event === "session_event" && e.data.includes(marker)),
        second
      )
    )
    .toBe(true);

  const events = await readCollector(page);
  expect(events.some((e) => e.event === "access_revoked" || e.event === "eof")).toBe(
    false
  );
  await context.close();
});

test("the guest page shows that the link has expired", async ({ browser }) => {
  const { sessionId, token, inviteId } = await guestSession();
  const { context, page } = await redeemGuest(browser, token);
  await page.goto(`/guest/s/${sessionId}`);
  await expect(page.getByTestId("guest-banner")).toBeVisible();
  await expect(page.getByTestId("session-live-status")).toHaveAttribute(
    "data-state",
    "live",
    { timeout: 20000 }
  );

  await sql`
    update guest_invites
    set expires_at = now() - interval '1 minute'
    where id = ${inviteId}
  `;

  await expect(page.getByTestId("guest-link-expired")).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByTestId("guest-link-expired")).toHaveText(
    "This link has expired"
  );
  await expect(page).toHaveURL(new RegExp(`/guest/s/${sessionId}`));
  await expect(page.getByText("Guest access denied")).toHaveCount(0);
  await context.close();
});
