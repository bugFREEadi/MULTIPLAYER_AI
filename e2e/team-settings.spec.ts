import { expect, test, type Page, type BrowserContext } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { signInToSessions } from "./sign-in";
import fs from "fs";
import path from "path";

/**
 * Part A — Team settings + switcher must work via real clicks.
 * Artifacts: e2e/artifacts/
 *
 * Planned cases → tests:
 * 1. Switcher highlight not white + Personal ↔ Team updates the trigger
 *    → "switcher: hover and keyboard highlight stay ink; switching updates trigger"
 * 2. Create team → Team settings
 *    → "switcher: Create team lands on Team settings"
 * 3. Rename updates header and sidebar
 *    → "rename updates header and sidebar"
 * 4. Role select Member → Admin → Member
 *    → "role select Member → Admin → Member"
 * 5. Invite pending then Revoke
 *    → "invite appears pending then revoke"
 * 6. Full removal + toast + Personal
 *    → "two-browser removal: teammate redirected; owner list updates"
 * 7. body pointer-events is never none
 *    → afterEach below (also asserted inside tests)
 */
test.describe.configure({ mode: "serial", timeout: 90000 });

const stamp = Date.now();
const ART = path.join(process.cwd(), "e2e/artifacts");
fs.mkdirSync(ART, { recursive: true });

const secret = process.env.CLERK_SECRET_KEY;
test.skip(!secret, "CLERK_SECRET_KEY required");

const client = createClerkClient({ secretKey: secret! });

let ownerEmail = "";
let ownerClerkId: string | null = null;
let teammateEmail = "";
let teammateClerkId: string | null = null;
let password = "";

async function signIn(page: Page, email: string) {
  await signInToSessions(page, email);
}

async function bodyPointerEvents(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body).pointerEvents);
}

function isNearWhite(color: string) {
  const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return false;
  const r = Number(m[1]);
  const g = Number(m[2]);
  const b = Number(m[3]);
  return r > 240 && g > 240 && b > 240;
}

async function assertInkText(locator: import("@playwright/test").Locator) {
  const colors = await locator.evaluate((el) => {
    // Name + subline only. The avatar tile is white-on-ink / white-on-accent by design.
    const nodes = [...el.querySelectorAll("p")];
    return nodes.map((node) => ({
      color: getComputedStyle(node).color,
      text: (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40),
    }));
  });
  expect(colors.length).toBeGreaterThan(0);
  for (const c of colors) {
    expect(isNearWhite(c.color), `white text "${c.text}" color=${c.color}`).toBe(
      false
    );
  }
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  const pe = await page
    .evaluate(() => getComputedStyle(document.body).pointerEvents)
    .catch(() => "auto");
  expect(pe).not.toBe("none");
});

test.beforeAll(async () => {
  password = `TeamPass!${stamp}Aa1`;
  ownerEmail = `team.owner.${stamp}+clerk_test@example.com`;
  teammateEmail = `team.mate.${stamp}+clerk_test@example.com`;
  const owner = await client.users.createUser({
    emailAddress: [ownerEmail],
    password,
    firstName: "Team",
    lastName: "Owner",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  ownerClerkId = owner.id;
  const mate = await client.users.createUser({
    emailAddress: [teammateEmail],
    password,
    firstName: "Team",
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

test("switcher: Create team lands on Team settings", async ({ page }) => {
  await signIn(page, ownerEmail);
  await page.goto("/sessions");

  const switcher = page.getByTestId("workspace-switcher");
  await expect(switcher).toBeVisible();
  await switcher.click();

  await page.getByTestId("workspace-create-team").click();
  await expect(page.getByTestId("create-team-dialog")).toBeVisible();
  const teamName = `Play Team ${stamp}`;
  await page.getByPlaceholder("Team name").fill(teamName);
  await Promise.all([
    page.waitForURL(/\/settings\/team/, { timeout: 20000 }),
    page.getByRole("button", { name: /^Create$/ }).click(),
  ]);
  await expect(page.getByRole("heading", { name: /Team settings/i })).toBeVisible({
    timeout: 15000,
  });
  await page.screenshot({
    path: path.join(ART, "team-settings-after-create.png"),
    fullPage: true,
  });
  expect(await bodyPointerEvents(page)).not.toBe("none");
});

test("switcher: hover and keyboard highlight stay ink; switching updates trigger", async ({
  page,
}) => {
  await signIn(page, ownerEmail);
  await page.goto("/sessions");

  const switcher = page.getByTestId("workspace-switcher");
  await expect(switcher).toBeVisible({ timeout: 15000 });
  await switcher.click();

  const menu = page.getByTestId("workspace-switcher-menu");
  await expect(menu).toBeVisible();
  const personal = menu.getByRole("menuitem", { name: /Personal/i }).first();
  const team = menu.getByRole("menuitem", { name: /Team ·/ }).first();
  await expect(personal).toBeVisible();
  await expect(team).toBeVisible();

  await personal.hover();
  await assertInkText(personal);
  await team.hover();
  await assertInkText(team);

  await personal.focus();
  await assertInkText(personal);
  await page.keyboard.press("Tab");
  const focused = menu.locator("[role=menuitem]:focus");
  await expect(focused).toBeVisible();
  await assertInkText(focused);

  await personal.click();
  await expect(switcher).toContainText("Personal");
  await expect(switcher).toContainText("Just you");

  await switcher.click();
  await page
    .getByTestId("workspace-switcher-menu")
    .getByRole("menuitem", { name: /Team ·/ })
    .first()
    .click();
  await expect(switcher).toContainText(/Team ·/);
  await expect(switcher).not.toContainText("Just you");
  expect(await bodyPointerEvents(page)).not.toBe("none");
});

test("rename updates header and sidebar", async ({ page }) => {
  await signIn(page, ownerEmail);
  await page.goto("/settings/team");
  await expect(page.getByRole("heading", { name: /Team settings|Personal/i })).toBeVisible();

  const input = page.getByTestId("team-name-input");
  // Ensure we're on a team — switcher create may have left us there
  const save = page.getByTestId("team-name-save");
  if (await save.count()) {
    await expect(save).toBeDisabled();
    const next = `Renamed Team ${stamp}`;
    await input.fill(next);
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByText(/Saved|Organization:|Team settings/i).first()).toBeVisible();
    await expect(page.getByText(next).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("workspace-switcher")).toContainText(
      next.slice(0, 12),
      { timeout: 10000 }
    );
    await page.screenshot({
      path: path.join(ART, "team-settings-renamed.png"),
      fullPage: true,
    });
  }
  expect(await bodyPointerEvents(page)).not.toBe("none");
});

test("invite appears pending then revoke", async ({ page }) => {
  await signIn(page, ownerEmail);
  await page.goto("/settings/team");
  const emailInput = page.getByTestId("invite-email");
  test.skip(!(await emailInput.count()), "Not on a team (invites hidden)");
  await emailInput.fill(teammateEmail);
  await page.getByTestId("send-invite").click();
  await expect(
    page.getByText(teammateEmail, { exact: true }).first()
  ).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: /^Revoke$/ }).first().click();
  await expect(page.getByText(teammateEmail, { exact: true })).toHaveCount(0, {
    timeout: 10000,
  });
  expect(await bodyPointerEvents(page)).not.toBe("none");
});

test("role select Member → Admin → Member", async ({ browser }) => {
  const ownerCtx = await browser.newContext();
  const mateCtx = await browser.newContext();
  const ownerPage = await ownerCtx.newPage();
  const matePage = await mateCtx.newPage();

  await signIn(ownerPage, ownerEmail);
  await signIn(matePage, teammateEmail);
  await ownerPage.goto("/settings/team");
  await expect(
    ownerPage.getByRole("heading", { name: /Team settings/i })
  ).toBeVisible({ timeout: 15000 });

  const invited = await ownerPage.evaluate(async (mateEmail) => {
    const ws = await fetch("/api/me/workspaces", { cache: "no-store" }).then(
      (r) => r.json()
    );
    const team = (ws.workspaces ?? []).find(
      (w: { kind: string }) => w.kind === "team"
    );
    if (!team) return { error: "no team" };
    const members = await fetch(`/api/orgs/${team.orgId}/members`, {
      cache: "no-store",
    }).then((r) => r.json());
    const already = (members.members ?? []).some(
      (m: { email?: string | null }) =>
        (m.email ?? "").toLowerCase() === mateEmail.toLowerCase()
    );
    if (already) return { orgId: team.orgId as string, already: true };
    const inv = await fetch(`/api/orgs/${team.orgId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: mateEmail }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (inv.status >= 400) {
      return { error: `invite ${inv.status}: ${inv.error ?? ""}` };
    }
    return {
      orgId: team.orgId as string,
      invitePath: inv.invite?.invitePath as string | undefined,
    };
  }, teammateEmail);

  if (!invited || "error" in invited) {
    throw new Error(`role setup failed: ${JSON.stringify(invited)}`);
  }
  if ("invitePath" in invited && invited.invitePath) {
    await matePage.goto(invited.invitePath);
    const accept = matePage.getByRole("button", { name: /Accept invite/i });
    const sessions = matePage.getByRole("heading", { name: "Sessions" });
    await expect(accept.or(sessions)).toBeVisible({ timeout: 15000 });
    if (await accept.isVisible()) {
      await accept.click();
      await expect(sessions).toBeVisible({ timeout: 15000 });
    }
  }

  await ownerPage.reload();
  const role = ownerPage.getByTestId("member-role-select");
  await expect(role).toBeVisible({ timeout: 15000 });
  await expect(role).toContainText("Member");

  await role.click();
  await ownerPage.locator("[data-slot='select-item']", { hasText: /^Admin$/ }).click();
  await expect(ownerPage.getByTestId("app-toaster")).toContainText(
    "Role updated to Admin",
    { timeout: 10000 }
  );
  await expect(role).toContainText("Admin");

  await role.click();
  await ownerPage.locator("[data-slot='select-item']", { hasText: /^Member$/ }).click();
  await expect(ownerPage.getByTestId("app-toaster")).toContainText(
    "Role updated to Member",
    { timeout: 10000 }
  );
  await expect(role).toContainText("Member");

  expect(await bodyPointerEvents(ownerPage)).not.toBe("none");
  await ownerCtx.close();
  await mateCtx.close();
});

test("two-browser removal: teammate redirected; owner list updates", async ({
  browser,
}) => {
  const ownerCtx: BrowserContext = await browser.newContext();
  const mateCtx: BrowserContext = await browser.newContext();
  const ownerPage = await ownerCtx.newPage();
  const matePage = await mateCtx.newPage();

  await signIn(ownerPage, ownerEmail);
  await signIn(matePage, teammateEmail);

  // Ensure a team exists and teammate is a member
  await ownerPage.goto("/settings/team");
  await expect(
    ownerPage.getByRole("heading", { name: /Team settings|Personal/i })
  ).toBeVisible({ timeout: 15000 });

  const ensured = await ownerPage.evaluate(async (mateEmail) => {
    let ws = await fetch("/api/me/workspaces", { cache: "no-store" }).then(
      (r) => r.json()
    );
    let team = (ws.workspaces ?? []).find(
      (w: { kind: string }) => w.kind === "team"
    );
    if (!team) {
      const created = await fetch("/api/orgs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: `Remove Team ${Date.now()}` }),
      }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
      if (created.status >= 400 || !created.org?.id) {
        return {
          error: `create team ${created.status}: ${created.error ?? ""}` as const,
        };
      }
      team = {
        orgId: created.org.id as string,
        kind: "team",
        name: created.org.name as string,
      };
      await fetch("/api/me/active-workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId: team.orgId }),
      });
      ws = await fetch("/api/me/workspaces", { cache: "no-store" }).then((r) =>
        r.json()
      );
      team =
        (ws.workspaces ?? []).find(
          (w: { kind: string; orgId: string }) => w.orgId === team.orgId
        ) ?? team;
    } else {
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
        (m.email ?? "").toLowerCase() === mateEmail.toLowerCase()
    );
    if (already) return { orgId: team.orgId as string, already: true };

    const inv = await fetch(`/api/orgs/${team.orgId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: mateEmail }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (inv.status >= 400) {
      return { error: `invite ${inv.status}: ${inv.error ?? ""}` as const };
    }
    return {
      orgId: team.orgId as string,
      invitePath: inv.invite?.invitePath as string | undefined,
    };
  }, teammateEmail);

  if (ensured && "error" in ensured) {
    throw new Error(`ensure teammate failed: ${JSON.stringify(ensured)}`);
  }

  if (ensured && "invitePath" in ensured && ensured.invitePath) {
    await matePage.goto(ensured.invitePath);
    const accept = matePage.getByRole("button", { name: /Accept invite/i });
    // Sign-in can accept the pending invite before this page paints the
    // button, and the invite page then redirects straight to Sessions.
    const sessions = matePage.getByRole("heading", { name: "Sessions" });
    await expect(accept.or(sessions)).toBeVisible({ timeout: 15000 });
    if (await accept.isVisible()) {
      await accept.click();
      await expect(sessions).toBeVisible({ timeout: 15000 });
    }
  }

  // Wait until teammate appears in the org members API
  await expect
    .poll(
      async () =>
        ownerPage.evaluate(async (orgId) => {
          const res = await fetch(`/api/orgs/${orgId}/members`, {
            cache: "no-store",
          });
          const data = await res.json();
          return (data.members ?? []).length as number;
        }, ensured && "orgId" in ensured ? ensured.orgId : ""),
      { timeout: 20000 }
    )
    .toBeGreaterThanOrEqual(2);

  // Create session + add mate as co_pilot via API from owner page
  const setup = await ownerPage.evaluate(async (mateEmail) => {
    const ws = await fetch("/api/me/workspaces", { cache: "no-store" }).then(
      (r) => r.json()
    );
    const team = (ws.workspaces ?? []).find(
      (w: { kind: string }) => w.kind === "team"
    );
    if (!team) return { error: "no team" };
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: team.orgId }),
    });
    const sess = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: `pw-remove-${Date.now()}` }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const sessionId = sess.session?.id as string | undefined;
    if (!sessionId) {
      return { error: `session create ${sess.status}` };
    }
    const add = await fetch(`/api/sessions/${sessionId}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: mateEmail, role: "co_pilot" }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    if (add.status >= 400) {
      return {
        error: `add member ${add.status}: ${add.error ?? JSON.stringify(add)}`,
      };
    }
    await fetch(`/api/sessions/${sessionId}/control-mode`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "open" }),
    });
    return { sessionId, orgId: team.orgId as string };
  }, teammateEmail);

  if (
    !setup ||
    "error" in setup ||
    !("sessionId" in setup) ||
    !setup.sessionId
  ) {
    throw new Error(`setup failed: ${JSON.stringify(setup)}`);
  }

  await matePage.goto(`/sessions/${setup.sessionId}`);
  await expect(matePage.getByTestId("session-live-status")).toHaveAttribute(
    "data-state",
    "live",
    { timeout: 20000 }
  );

  // Take control if possible
  const take = matePage.getByRole("button", { name: /Take control|Drive/i });
  if (await take.count()) {
    await take.first().click();
    await expect(matePage.getByTestId("current-controller")).toContainText("(you)", {
      timeout: 10000,
    });
  }

  await ownerPage.goto(`/settings/team?org=${setup.orgId}`);
  await expect(ownerPage.getByRole("heading", { name: /Team settings/i })).toBeVisible({
    timeout: 10000,
  });
  await expect(ownerPage.getByRole("button", { name: /^Remove$/ }).first()).toBeVisible({
    timeout: 15000,
  });
  const removeBtn = ownerPage.getByRole("button", { name: /^Remove$/ }).first();
  await removeBtn.click();
  await ownerPage.getByTestId("confirm-remove-member").click();

  // access_revoked is the fast path; the heartbeat backstop is 10s
  await expect(matePage).toHaveURL(/\/sessions\/?(\?|$)/, { timeout: 20000 });
  await expect(matePage.getByTestId("app-toaster")).toContainText(
    /You were removed from .+/,
    { timeout: 10000 }
  );
  await expect(
    matePage.getByTestId("workspace-switcher")
  ).toContainText(/Personal/i, { timeout: 10000 });

  // Owner members list no longer includes Remove for the teammate
  await expect(ownerPage.getByRole("button", { name: /^Remove$/ })).toHaveCount(0, {
    timeout: 10000,
  });

  await ownerPage.screenshot({
    path: path.join(ART, "owner-after-remove.png"),
    fullPage: true,
  });
  await matePage.screenshot({
    path: path.join(ART, "teammate-after-remove.png"),
    fullPage: true,
  });

  expect(await bodyPointerEvents(ownerPage)).not.toBe("none");
  expect(await bodyPointerEvents(matePage)).not.toBe("none");

  await ownerCtx.close();
  await mateCtx.close();
});
