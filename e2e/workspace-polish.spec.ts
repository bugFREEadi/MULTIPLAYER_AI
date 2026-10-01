import { expect, test, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";
import fs from "fs";
import path from "path";

/**
 * Workspace polish — real clicks.
 * 1. Team session → Personal from sidebar lands on /sessions and closes SSE
 * 2. Viewing popover switches header, sections, sidebar, ?org=
 * 3. Owner team role Member → Admin → Member, live in the other window
 * 4. Session role Co-Pilot → Reviewer → Co-Pilot, live in the other window
 * 5. Danger zone by wheel and by nav; active item updates
 * 6. Personal page shows "Personal" with no email, nudge, Owner chip, or name field
 * 7. Timeline categories have distinct left-rule colors
 * 8. A recently active member does not show "Never"
 */
test.describe.configure({ mode: "serial", timeout: 120000 });

const ART = path.join(process.cwd(), "e2e/artifacts");
fs.mkdirSync(ART, { recursive: true });

const secret = process.env.CLERK_SECRET_KEY;
test.skip(!secret, "CLERK_SECRET_KEY required");

const client = createClerkClient({ secretKey: secret! });
const stamp = Date.now();

let ownerEmail = "";
let ownerClerkId: string | null = null;
let teammateEmail = "";
let teammateClerkId: string | null = null;

async function signIn(page: Page, email: string) {
  await setupClerkTestingToken({ page });
  await page.goto("/sign-in");
  await clerk.signIn({ page, emailAddress: email });
  await page.goto("/sessions");
  await expect(page).not.toHaveURL(/sign-in|sign-up/);
}

async function ensureTeam(page: Page, mateEmail: string) {
  return page.evaluate(async (email) => {
    let ws = await fetch("/api/me/workspaces", { cache: "no-store" }).then((r) =>
      r.json()
    );
    let team = (ws.workspaces ?? []).find(
      (w: { kind: string }) => w.kind === "team"
    ) as { orgId: string; name: string } | undefined;
    if (!team) {
      const created = await fetch("/api/orgs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: `Polish Team ${Date.now()}` }),
      }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
      if (created.status >= 400 || !created.org?.id) {
        return { error: `create ${created.status}` };
      }
      team = { orgId: created.org.id, name: created.org.name };
      await fetch("/api/me/active-workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId: team.orgId }),
      });
    }
    const members = await fetch(`/api/orgs/${team.orgId}/members`, {
      cache: "no-store",
    }).then((r) => r.json());
    const already = (members.members ?? []).some(
      (m: { email?: string | null }) =>
        (m.email ?? "").toLowerCase() === email.toLowerCase()
    );
    if (already) return { orgId: team.orgId, name: team.name, already: true };
    const inv = await fetch(`/api/orgs/${team.orgId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (inv.status >= 400) return { error: `invite ${inv.status}: ${inv.error ?? ""}` };
    return {
      orgId: team.orgId,
      name: team.name,
      invitePath: inv.invite?.invitePath as string | undefined,
    };
  }, mateEmail);
}

test.beforeAll(async () => {
  ownerEmail = `polish.owner.${stamp}+clerk_test@example.com`;
  teammateEmail = `polish.mate.${stamp}+clerk_test@example.com`;
  const password = `Polish!${stamp}Aa1`;
  const owner = await client.users.createUser({
    emailAddress: [ownerEmail],
    password,
    firstName: "Polish",
    lastName: "Owner",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  ownerClerkId = owner.id;
  const mate = await client.users.createUser({
    emailAddress: [teammateEmail],
    password,
    firstName: "Polish",
    lastName: "Mate",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  teammateClerkId = mate.id;
});

test.afterAll(async () => {
  if (ownerClerkId) await client.users.deleteUser(ownerClerkId).catch(() => {});
  if (teammateClerkId)
    await client.users.deleteUser(teammateClerkId).catch(() => {});
});

test("team session switch to Personal closes the session and its SSE", async ({
  page,
}) => {
  await signIn(page, ownerEmail);
  const team = await ensureTeam(page, teammateEmail);
  if (!team || "error" in team) throw new Error(JSON.stringify(team));

  const created = await page.evaluate(async () => {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Polish team session" }),
    });
    return { status: res.status, ...(await res.json()) };
  });
  if (created.status >= 400 || !created.session?.id) {
    throw new Error(`session ${created.status}`);
  }

  const failures: string[] = [];
  page.on("requestfailed", (req) => {
    if (req.url().includes("/live")) {
      failures.push(req.failure()?.errorText ?? "failed");
    }
  });

  const liveStarted = page.waitForRequest((r) => r.url().includes("/live"));
  await page.goto(`/sessions/${created.session.id}`);
  await expect(page.getByRole("heading", { name: "Polish team session" })).toBeVisible({
    timeout: 15000,
  });
  await liveStarted;

  await page.getByTestId("workspace-switcher").click();
  const personal = page
    .getByTestId("workspace-switcher-menu")
    .getByRole("menuitem")
    .filter({ hasText: "Personal" })
    .first();
  await personal.click();

  await expect(page).toHaveURL(/\/sessions\/?$/, { timeout: 15000 });
  await expect(page.getByTestId("workspace-switcher")).toContainText("Personal");
  await expect(page.getByTestId("app-toaster")).toContainText("Switched to Personal");
  await expect(page.getByRole("heading", { name: "Polish team session" })).toHaveCount(0);

  await expect
    .poll(() => failures.some((f) => /aborted|ERR_ABORTED/i.test(f)), {
      timeout: 8000,
    })
    .toBe(true);
});

test("Viewing popover switches header, sections, sidebar, and ?org=", async ({
  page,
}) => {
  await signIn(page, ownerEmail);
  const team = await ensureTeam(page, teammateEmail);
  if (!team || "error" in team) throw new Error(JSON.stringify(team));
  await page.goto(`/settings/organization?org=${team.orgId}`);
  await expect(page.getByRole("heading", { name: /Team settings/i })).toBeVisible({
    timeout: 15000,
  });
  const teamName = (
    await page.getByTestId("viewing-workspace").innerText()
  ).replace(/^Viewing:\s*/, "").trim();

  await page.getByTestId("viewing-workspace").click();
  const menu = page.getByTestId("viewing-menu");
  await expect(menu.getByText("PERSONAL", { exact: true })).toBeVisible();
  await expect(menu.getByText("TEAMS", { exact: true })).toBeVisible();
  await menu.getByRole("button", { name: /Personal/ }).first().click();

  await expect(page).toHaveURL(/\/settings\/organization\?org=/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: /Personal workspace/i })).toBeVisible();
  await expect(page.getByTestId("viewing-workspace")).toContainText("Personal");
  await expect(page.getByTestId("workspace-switcher")).toContainText("Personal");
  await expect(page.getByTestId("settings-nav-general")).toBeVisible();
  await expect(page.getByTestId("settings-nav-members")).toHaveCount(0);
  await expect(page.getByTestId("app-toaster")).toContainText("Switched to Personal");

  await page.getByTestId("viewing-workspace").click();
  await page
    .getByTestId("viewing-menu")
    .getByRole("button", { name: teamName })
    .click();
  await expect(page.getByRole("heading", { name: /Team settings/i })).toBeVisible({
    timeout: 15000,
  });
  await expect(page).toHaveURL(/org=/);
});

test("owner changes the teammate team role and the other window updates", async ({
  browser,
}) => {
  const ownerCtx = await browser.newContext();
  const mateCtx = await browser.newContext();
  const ownerPage = await ownerCtx.newPage();
  const matePage = await mateCtx.newPage();
  await signIn(ownerPage, ownerEmail);
  await signIn(matePage, teammateEmail);

  const team = await ensureTeam(ownerPage, teammateEmail);
  if (!team || "error" in team) throw new Error(JSON.stringify(team));
  if ("invitePath" in team && team.invitePath) {
    await matePage.goto(team.invitePath);
    const accept = matePage.getByRole("button", { name: /Accept invite/i });
    await expect(accept).toBeVisible({ timeout: 10000 });
    await accept.click();
    await matePage.waitForTimeout(800);
  }

  await ownerPage.goto(`/settings/organization?org=${team.orgId}`);
  await matePage.goto(`/settings/organization?org=${team.orgId}`);
  await expect(ownerPage.getByRole("heading", { name: /Team settings/i })).toBeVisible({
    timeout: 15000,
  });
  await expect(matePage.getByRole("heading", { name: /Team settings/i })).toBeVisible({
    timeout: 15000,
  });

  const role = ownerPage.getByTestId("member-role-select");
  await expect(role).toContainText("Member");
  await role.click();
  await ownerPage.locator("[data-slot='select-item']", { hasText: /^Admin$/ }).click();
  await expect(ownerPage.getByTestId("app-toaster")).toContainText(
    "Role updated to Admin"
  );
  await expect(matePage.getByText(/You're an Admin/i)).toBeVisible({ timeout: 15000 });

  await role.click();
  await ownerPage.locator("[data-slot='select-item']", { hasText: /^Member$/ }).click();
  await expect(ownerPage.getByTestId("app-toaster")).toContainText(
    "Role updated to Member"
  );
  await expect(matePage.getByText(/You're a Member/i)).toBeVisible({ timeout: 15000 });

  const lastActive = ownerPage.getByTestId("member-last-active").first();
  await expect(lastActive).not.toHaveText("Never");
  await ownerPage.screenshot({
    path: path.join(ART, "members-last-active.png"),
    fullPage: false,
  });

  await ownerCtx.close();
  await mateCtx.close();
});

test("session owner changes session role and the other window updates", async ({
  browser,
}) => {
  const ownerCtx = await browser.newContext();
  const mateCtx = await browser.newContext();
  const ownerPage = await ownerCtx.newPage();
  const matePage = await mateCtx.newPage();
  await signIn(ownerPage, ownerEmail);
  await signIn(matePage, teammateEmail);

  const team = await ensureTeam(ownerPage, teammateEmail);
  if (!team || "error" in team) throw new Error(JSON.stringify(team));
  if ("invitePath" in team && team.invitePath) {
    await matePage.goto(team.invitePath);
    const accept = matePage.getByRole("button", { name: /Accept invite/i });
    await expect(accept).toBeVisible({ timeout: 10000 });
    await accept.click();
    await matePage.waitForTimeout(800);
  }
  await ownerPage.goto(`/settings/organization?org=${team.orgId}`);

  const sessionId = await ownerPage.evaluate(async (email) => {
    const created = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Polish role session" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (created.status >= 400 || !created.session?.id) {
      return { error: `create ${created.status}` };
    }
    const added = await fetch(`/api/sessions/${created.session.id}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role: "co_pilot" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (added.status >= 400) return { error: `add ${added.status} ${added.error ?? ""}` };
    return { id: created.session.id as string };
  }, teammateEmail);
  if (!sessionId || "error" in sessionId) throw new Error(JSON.stringify(sessionId));

  await ownerPage.goto(`/sessions/${sessionId.id}`);
  await matePage.goto(`/sessions/${sessionId.id}`);
  const select = ownerPage.getByTestId("session-role-select");
  await expect(select).toBeVisible({ timeout: 15000 });
  await expect(select).toContainText("Co-Pilot");

  await select.click();
  await ownerPage.locator("[data-slot='select-item']", { hasText: /^Reviewer$/ }).click();
  await expect(ownerPage.getByTestId("app-toaster")).toContainText(
    "Session role updated to Reviewer"
  );
  await expect(matePage.getByTestId("member-badge-reviewer")).toBeVisible({
    timeout: 15000,
  });

  await select.click();
  await ownerPage.locator("[data-slot='select-item']", { hasText: /^Co-Pilot$/ }).click();
  await expect(ownerPage.getByTestId("app-toaster")).toContainText(
    "Session role updated to Co-Pilot"
  );
  await expect(matePage.getByTestId("member-badge-co_pilot")).toBeVisible({
    timeout: 15000,
  });

  await ownerCtx.close();
  await mateCtx.close();
});

test("danger zone is reachable by wheel and by the nav item", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await signIn(page, ownerEmail);
  const team = await ensureTeam(page, teammateEmail);
  if (!team || "error" in team) throw new Error(JSON.stringify(team));
  await page.goto(`/settings/organization?org=${team.orgId}`);
  await expect(page.getByTestId("settings-nav-danger")).toBeVisible({ timeout: 15000 });

  const before = await page.locator("#app-main").evaluate((el) => el.scrollTop);
  const box = await page.locator("#app-main").boundingBox();
  if (!box) throw new Error("app-main missing");
  await page.mouse.move(box.x + box.width / 2, box.y + 180);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 900);
  await page.keyboard.press("PageDown");
  await page.keyboard.press("Space");
  const danger = page.locator("#danger");
  await expect
    .poll(
      async () => page.locator("#app-main").evaluate((el) => el.scrollTop),
      { timeout: 5000 }
    )
    .toBeGreaterThan(before);
  await expect(danger).toBeInViewport({ timeout: 5000 });

  await page.locator("#app-main").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.getByTestId("settings-nav-danger").click();
  await expect(danger).toBeInViewport({ timeout: 5000 });
  await expect(page.getByTestId("settings-nav-danger")).toHaveAttribute(
    "data-active",
    "true"
  );
  await page.screenshot({
    path: path.join(ART, "team-settings-danger.png"),
    fullPage: false,
  });
});

test("personal workspace page hides email, nudge, owner chip, and name field", async ({
  page,
}) => {
  await signIn(page, ownerEmail);
  await page.goto("/settings/organization");
  if (await page.getByRole("heading", { name: /Team settings/i }).count()) {
    await page.getByTestId("workspace-switcher").click();
    await page
      .getByTestId("workspace-switcher-menu")
      .getByRole("menuitem")
      .filter({ hasText: "Personal" })
      .first()
      .click();
  }
  await expect(page.getByRole("heading", { name: /Personal workspace/i })).toBeVisible({
    timeout: 15000,
  });
  const main = page.locator("#app-main");
  await expect(main.getByText("Just you").first()).toBeVisible();
  await expect(page.getByTestId("viewing-workspace")).toContainText("Personal");
  await expect(page.getByTestId("workspace-switcher")).toContainText("Personal");
  await expect(main.getByText(/@/)).toHaveCount(0);
  await expect(main.getByText(/clearer name/i)).toHaveCount(0);
  await expect(main.getByText(/You're the Owner/i)).toHaveCount(0);
  await expect(page.getByTestId("team-name-input")).toHaveCount(0);
  await expect(page.getByText("Create a team")).toBeVisible();
  await page.screenshot({
    path: path.join(ART, "personal-workspace-settings.png"),
    fullPage: false,
  });
});

test("timeline categories use distinct left-rule colors", async ({ page }) => {
  await signIn(page, ownerEmail);
  const team = await ensureTeam(page, teammateEmail);
  if (!team || "error" in team) throw new Error(JSON.stringify(team));
  await page.goto(`/settings/organization?org=${team.orgId}`);

  const sessionId = await page.evaluate(async (email) => {
    const created = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Polish timeline",
        session_template: "bug_triage",
      }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (created.status >= 400 || !created.session?.id) {
      return { error: `create ${created.status} ${created.error ?? ""}` };
    }
    const id = created.session.id as string;
    const msg = await fetch(`/api/sessions/${id}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event_type: "user_message",
        payload: { content: "Polish timeline hello" },
      }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (msg.status >= 400) return { error: `message ${msg.status} ${msg.error ?? ""}` };
    const handoff = await fetch(`/api/sessions/${id}/handoff`, {
      method: "POST",
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (handoff.status >= 400) {
      return { error: `handoff ${handoff.status} ${handoff.error ?? ""}` };
    }
    const released = await fetch(`/api/sessions/${id}/control/release`, {
      method: "POST",
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (released.status >= 400) {
      return { error: `release ${released.status} ${released.error ?? ""}` };
    }
    const added = await fetch(`/api/sessions/${id}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role: "co_pilot" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (added.status >= 400) return { error: `member ${added.status}` };
    const changed = await fetch(`/api/sessions/${id}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role: "reviewer" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (changed.status >= 400) return { error: `role ${changed.status}` };
    return { id };
  }, teammateEmail);
  if (!sessionId || "error" in sessionId) throw new Error(JSON.stringify(sessionId));

  await page.goto(`/sessions/${sessionId.id}`);
  await expect(page.getByTestId("timeline-legend")).toBeVisible({ timeout: 15000 });
  for (const id of ["human", "agent", "control", "access", "system"]) {
    await expect
      .poll(
        async () => page.locator(`[data-timeline-category="${id}"]`).count(),
        { timeout: 20000 }
      )
      .toBeGreaterThan(0);
  }

  const colors = await page.evaluate(() => {
    const ids = ["human", "agent", "control", "access", "system"];
    const out: Record<string, string> = {};
    for (const id of ids) {
      const el = document.querySelector(`[data-timeline-category="${id}"]`);
      out[id] = el ? getComputedStyle(el).borderLeftColor : "";
    }
    return out;
  });
  for (const id of ["human", "agent", "control", "access", "system"]) {
    expect(colors[id], id).toBeTruthy();
  }
  const unique = new Set(Object.values(colors));
  expect(unique.size).toBe(5);

  await page.screenshot({
    path: path.join(ART, "timeline-legend.png"),
    fullPage: false,
  });
});
