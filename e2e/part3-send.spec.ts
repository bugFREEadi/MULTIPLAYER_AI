import { expect, test, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";
import postgres from "postgres";

/**
 * Part 3 — composer reasons, personal vs team invite, shared help content.
 */
test.describe.configure({ mode: "serial", timeout: 120000 });

const stamp = Date.now();
const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
const client = secret ? createClerkClient({ secretKey: secret }) : null;
const sql = dbUrl ? postgres(dbUrl, { prepare: false, max: 1 }) : null;

let ownerEmail = "";
let ownerClerkId: string | null = null;
let mateEmail = "";
let mateClerkId: string | null = null;
let teamOrgId = "";
let teamName = "";
let sessionId = "";

async function signIn(page: Page, email: string) {
  await setupClerkTestingToken({ page });
  await page.goto("/sign-in");
  await clerk.signIn({ page, emailAddress: email });
  await page.goto("/sessions");
  await expect(page).not.toHaveURL(/sign-in|sign-up/);
  let me = await page.request.get("/api/sessions");
  if (!me.ok()) {
    await page.waitForTimeout(400);
    me = await page.request.get("/api/sessions");
  }
  expect(me.ok(), `session list for ${email} ${me.status()}`).toBeTruthy();
}

test("help page renders workspaces section and owner-cannot-send FAQ", async ({
  page,
}) => {
  await page.goto("/help/roles");
  const section = page.getByTestId("workspaces-help");
  await expect(section).toBeVisible();
  await expect(section.getByRole("heading", { name: "Workspaces, organizations, and guests" })).toBeVisible();
  const faq = page.getByTestId("owner-cannot-send-faq");
  await expect(faq).toBeVisible();
  await expect(faq).toContainText("Someone else is driving");
  await expect(faq).toContainText("Budget limit reached");
  await expect(faq).not.toContainText("read-only merged branch");
  const matrix = page.getByRole("heading", { name: "Capability matrix" });
  const sectionBox = await section.boundingBox();
  const matrixBox = await matrix.boundingBox();
  expect(sectionBox && matrixBox && sectionBox.y < matrixBox.y).toBeTruthy();
});

test.beforeAll(async () => {
  if (!client) return;
  ownerEmail = `p3.owner.${stamp}+clerk_test@example.com`;
  mateEmail = `p3.mate.${stamp}+clerk_test@example.com`;
  const owner = await client!.users.createUser({
    emailAddress: [ownerEmail],
    password: `Part3!${stamp}Aa`,
    firstName: "Riya",
    lastName: "Owner",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  ownerClerkId = owner.id;
  const mate = await client!.users.createUser({
    emailAddress: [mateEmail],
    password: `Part3!${stamp}Aa`,
    firstName: "Mate",
    lastName: "Pilot",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  mateClerkId = mate.id;
});

test.afterAll(async () => {
  if (ownerClerkId && client) await client.users.deleteUser(ownerClerkId).catch(() => {});
  if (mateClerkId && client) await client.users.deleteUser(mateClerkId).catch(() => {});
  await sql?.end({ timeout: 2 }).catch(() => {});
});

test("personal session hides Add member and explains the guest link", async ({
  page,
}) => {
  test.skip(!client, "CLERK_SECRET_KEY required");
  await signIn(page, ownerEmail);
  const created = await page.request.post("/api/sessions", {
    data: { title: `Personal ${stamp}` },
  });
  expect(created.ok()).toBeTruthy();
  const body = (await created.json()) as { session: { id: string } };
  await page.goto(`/sessions/${body.session.id}`);
  await page.getByTestId("open-invite-modal").click();
  await expect(page.getByTestId("personal-share-note")).toContainText(
    "Personal workspace"
  );
  await expect(page.getByTestId("add-member-tab")).toHaveCount(0);
  await expect(page.getByTestId("guest-helper")).toContainText(
    "never join your organization"
  );
  await expect(page.getByTestId("invite-guest")).toContainText(
    "Invite outside guest (link)"
  );
});

test("team Add member search lists only that organization", async ({
  page,
  browser,
}) => {
  test.skip(!client || !sql, "CLERK_SECRET_KEY and DATABASE_URL required");
  await signIn(page, ownerEmail);
  teamName = `Part3 Team ${stamp}`;
  const team = await page.request.post("/api/orgs", { data: { name: teamName } });
  expect(team.status()).toBe(201);
  const teamBody = (await team.json()) as { org: { id: string; name: string } };
  teamOrgId = teamBody.org.id;

  const mateContext = await browser.newContext();
  const matePage = await mateContext.newPage();
  await signIn(matePage, mateEmail);
  await mateContext.close();

  const [owner] = await sql!<{ id: string }[]>`
    select id from users where clerk_id = ${ownerClerkId}
  `;
  const [mate] = await sql!<{ id: string }[]>`
    select id from users where clerk_id = ${mateClerkId}
  `;
  expect(owner?.id && mate?.id).toBeTruthy();
  await sql!`
    insert into org_memberships (org_id, user_id, org_role)
    values (${teamOrgId}::uuid, ${mate!.id}::uuid, 'admin')
    on conflict (org_id, user_id) do nothing
  `;

  const created = await page.request.post("/api/sessions", {
    data: { title: `Team session ${stamp}` },
  });
  expect(created.ok()).toBeTruthy();
  const body = (await created.json()) as { session: { id: string } };
  sessionId = body.session.id;
  const added = await page.request.post(`/api/sessions/${sessionId}/members`, {
    data: { email: mateEmail, role: "pilot" },
  });
  expect(added.ok()).toBeTruthy();

  await page.goto(`/sessions/${sessionId}`);
  const chip = page.getByTestId("member-badge-pilot");
  await expect(chip).toBeVisible({ timeout: 15000 });
  await expect(chip).toHaveAttribute(
    "title",
    new RegExp(`Admin in ${teamName} · Pilot in this session`)
  );

  await page.getByTestId("open-invite-modal").click();
  await expect(page.getByTestId("add-member-search")).toHaveAttribute(
    "placeholder",
    `Search members of ${teamName}`
  );
  await expect(page.getByTestId("add-member-results")).not.toContainText(ownerEmail);
  await page.getByTestId("add-member-search").fill("nobody-xyz");
  await expect(page.getByTestId("add-member-empty")).toContainText(
    "No matches in this team organization."
  );
  await page.getByTestId("add-member-search").fill("Mate");
  await expect(page.getByTestId("add-member-hit")).toContainText(mateEmail);
});

test("composer explains why sending is blocked and Take control works", async ({
  page,
  browser,
}) => {
  test.skip(!client || !sql || !sessionId, "team session required");
  const [owner] = await sql!<{ id: string }[]>`
    select id from users where clerk_id = ${ownerClerkId}
  `;
  const [mate] = await sql!<{ id: string }[]>`
    select id from users where clerk_id = ${mateClerkId}
  `;

  await sql!`
    update sessions set controller_user_id = ${mate!.id}::uuid, status = 'active'
    where id = ${sessionId}::uuid
  `;

  await signIn(page, ownerEmail);
  await page.goto(`/sessions/${sessionId}`);
  const block = page.getByTestId("composer-block");
  await expect(block).toHaveAttribute("data-reason", "not_controller", {
    timeout: 15000,
  });
  await expect(block).toContainText("is driving");
  await page.getByTestId("composer-action").click();
  await expect(page.locator("form.composer")).toBeVisible({ timeout: 15000 });

  await sql!`
    update sessions set status = 'paused_checkpoint', controller_user_id = ${owner!.id}::uuid
    where id = ${sessionId}::uuid
  `;
  await page.reload();
  await expect(block).toHaveAttribute("data-reason", "paused_checkpoint");
  await expect(block).toContainText("Paused for approval");
  await expect(page.getByTestId("composer-action")).toContainText("View checkpoint");

  await sql!`
    update sessions set status = 'active' where id = ${sessionId}::uuid
  `;
  await page.request.post(`/api/sessions/${sessionId}/members`, {
    data: { email: mateEmail, role: "reviewer" },
  });
  const mateContext = await browser.newContext();
  const matePage = await mateContext.newPage();
  await signIn(matePage, mateEmail);
  await matePage.goto(`/sessions/${sessionId}`);
  await expect(matePage.getByPlaceholder("Suggest a next message…")).toBeVisible({
    timeout: 15000,
  });
  await expect(matePage.getByTestId("composer-block")).toHaveCount(0);

  await page.request.post(`/api/sessions/${sessionId}/members`, {
    data: { email: mateEmail, role: "observer" },
  });
  await matePage.reload();
  await expect(matePage.getByTestId("composer-block")).toHaveAttribute(
    "data-reason",
    "role_cannot_send"
  );
  await expect(matePage.getByTestId("composer-block")).toContainText("View only");

  await page.request.post(`/api/sessions/${sessionId}/members`, {
    data: { email: mateEmail, role: "pilot" },
  });
  await mateContext.close();

  await page.reload();
  await expect(page.locator("form.composer")).toBeVisible({ timeout: 15000 });

  const sent = await page.request.post(`/api/sessions/${sessionId}/events`, {
    data: {
      event_type: "user_message",
      payload: { content: "seed a timeline point" },
    },
  });
  expect(sent.ok()).toBeTruthy();
  await page.reload();
  const scrub = page.locator("[data-testid^='scrub-']").first();
  await expect(scrub).toBeVisible({ timeout: 20000 });

  let streamHits = 0;
  await page.route("**/api/sessions/**/stream", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    streamHits += 1;
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({
      status: 200,
      contentType: "text/plain",
      body: "Working on it.",
    });
  });
  await page.locator("form.composer input").fill("hello from part 3");
  await page.locator("form.composer button[type=submit]").click();
  await expect(page.getByTestId("composer-block")).toHaveAttribute(
    "data-reason",
    "agent_running"
  );
  await expect(page.getByTestId("composer-block")).toContainText(
    "Agent is responding"
  );
  await expect.poll(() => streamHits).toBeGreaterThan(0);
  await page.unroute("**/api/sessions/**/stream");

  await scrub.click();
  await expect(page.getByTestId("composer-block")).toHaveAttribute(
    "data-reason",
    "replay_mode"
  );
  await page.getByTestId("composer-action").click();
  await expect(page.locator("form.composer")).toBeVisible();
});

test("settings What's the difference and Roles drawer share the glossary", async ({
  page,
}) => {
  test.skip(!client || !sessionId, "signed-in session required");
  await signIn(page, ownerEmail);
  await page.goto("/settings/organization");
  await page.getByTestId("whats-the-difference").click();
  await expect(page.getByTestId("workspace-help")).toContainText(
    "Personal workspace"
  );
  await expect(page.getByTestId("workspace-help")).toContainText(
    "Team organization"
  );
  await page.goto(`/sessions/${sessionId}`);
  await page.getByTestId("open-roles-drawer").click();
  await page.getByTestId("roles-personal-vs-team").click();
  await expect(page.getByTestId("roles-drawer").getByTestId("workspace-help")).toContainText(
    "I'm a freelancer"
  );
});
