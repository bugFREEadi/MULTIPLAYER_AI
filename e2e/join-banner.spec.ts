import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { signInToSessions } from "./sign-in";

/**
 * The join banner clears once an access request is approved.
 *
 * Redis pub/sub has no replay, so an approval published while the requester's
 * live stream is not subscribed used to strand the banner until a reload.
 * The live channel re-reads access on every `ready`, which the server sends
 * after it subscribes.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
test.skip(!secret, "CLERK_SECRET_KEY required");

const client = createClerkClient({ secretKey: secret! });
const stamp = Date.now();
const password = `Banner!${stamp}Aa1`;
const ownerEmail = `banner.owner.${stamp}+clerk_test@example.com`;
const memberEmail = `banner.member.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];

let owner: Page;
let member: Page;
let orgId = "";

async function createUser(email: string, first: string) {
  const created = await client.users.createUser({
    emailAddress: [email],
    password,
    firstName: first,
    lastName: "Banner",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  clerkIds.push(created.id);
}

/** A team session every member can view but nobody has a seat on yet. */
async function teamViewableSession(title: string) {
  const created = await owner.evaluate(async (sessionTitle) => {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: sessionTitle, general_access: "team" }),
    });
    return { status: res.status, ...(await res.json()) };
  }, title);
  expect(created.status, JSON.stringify(created)).toBe(201);
  return created.session.id as string;
}

async function requestToJoin(sessionId: string) {
  await member.goto(`/sessions/${sessionId}`);
  const banner = member.getByTestId("implicit-access-banner");
  await expect(banner).toContainText("Request to join", { timeout: 20000 });
  await expect(member.getByTestId("session-live-status")).toHaveAttribute(
    "data-state",
    "live",
    { timeout: 20000 }
  );
  // The click fires a fetch the page does not await. Wait for that POST
  // before any reload, or the navigation cancels it and no request exists.
  const posted = member.waitForResponse(
    (res) =>
      res.url().includes(`/api/sessions/${sessionId}/access-requests`) &&
      res.request().method() === "POST"
  );
  await member.getByTestId("request-to-join").click();
  const response = await posted;
  expect(response.status(), await response.text()).toBe(201);
  return banner;
}

async function approveLatestRequest(sessionId: string) {
  const resolved = await owner.evaluate(async (id) => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const list = await fetch(`/api/sessions/${id}/access-requests`, {
        cache: "no-store",
      }).then((r) => r.json());
      const pending = (list.requests ?? [])[0];
      if (pending) {
        const res = await fetch(`/api/sessions/${id}/access-requests`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "approve",
            request_id: pending.id,
            role: "co_pilot",
          }),
        });
        return { status: res.status, body: await res.json() };
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return { status: 0, body: { error: "no pending request" } };
  }, sessionId);
  expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  await createUser(ownerEmail, "Ola");
  await createUser(memberEmail, "Mika");

  owner = await (await browser.newContext()).newPage();
  member = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(member, memberEmail);

  const setup = await owner.evaluate(async (email) => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Banner Team ${Date.now()}` }),
    }).then((r) => r.json());
    const id = created.org?.id as string;
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
    const invite = await fetch(`/api/orgs/${id}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    }).then((r) => r.json());
    return { orgId: id, token: invite.invite?.token as string };
  }, memberEmail);
  orgId = setup.orgId;

  await member.evaluate(async ({ token, id }) => {
    await fetch(`/api/org-invites/${token}`, { method: "POST" });
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
  }, { token: setup.token, id: orgId });
});

test.afterAll(async () => {
  for (const id of clerkIds) {
    await client.users.deleteUser(id).catch(() => {});
  }
});

test("approval clears the join banner on every cycle", async () => {
  for (let cycle = 1; cycle <= 3; cycle++) {
    const sessionId = await teamViewableSession(`Banner cycle ${cycle} ${stamp}`);
    const banner = await requestToJoin(sessionId);
    await approveLatestRequest(sessionId);
    await expect(banner, `cycle ${cycle}`).toBeHidden({ timeout: 10000 });
    await expect(
      member.locator("header").getByText(/co pilot/i).first()
    ).toBeVisible();
  }
});

test("approval missed while the live stream is down clears on reconnect", async () => {
  const sessionId = await teamViewableSession(`Banner offline ${stamp}`);
  const banner = await requestToJoin(sessionId);

  // Drop the live channel, then reload so the page runs with no subscription.
  // The approval below is published into that gap and never reaches this tab.
  await member.route("**/api/sessions/*/live", (route) => route.abort());
  await member.reload();
  await expect(banner).toContainText("Request to join", { timeout: 20000 });

  await approveLatestRequest(sessionId);
  await expect(banner).toBeVisible();

  await member.unroute("**/api/sessions/*/live");
  await expect(member.getByTestId("session-live-status")).toHaveAttribute(
    "data-state",
    "live",
    { timeout: 25000 }
  );
  await expect(banner).toBeHidden({ timeout: 10000 });
  await expect(
    member.locator("header").getByText(/co pilot/i).first()
  ).toBeVisible();
});
