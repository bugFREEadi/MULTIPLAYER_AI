import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { captureSignedInState, signInToSessions } from "./sign-in";

/**
 * A1 — Cmd/Ctrl+K command palette: jump to sessions, settings pages, recent items.
 */
test.describe.configure({ mode: "serial", timeout: 120000 });

const secret = process.env.CLERK_SECRET_KEY;
test.skip(!secret, "CLERK_SECRET_KEY required");

const client = createClerkClient({ secretKey: secret! });
const stamp = Date.now();
const password = `Palette!${stamp}Aa1`;
const ownerEmail = `palette.owner.${stamp}+clerk_test@example.com`;
const otherEmail = `palette.other.${stamp}+clerk_test@example.com`;
const sessionTitle = `Palette target ${stamp}`;
const clerkIds: string[] = [];
const ownerState = "e2e/.auth/command-palette-owner.json";
let sessionId = "";

mkdirSync("e2e/.auth", { recursive: true });
writeFileSync(ownerState, JSON.stringify({ cookies: [], origins: [] }));

test.use({ storageState: ownerState });

async function createUser(email: string, first: string) {
  const created = await client.users.createUser({
    emailAddress: [email],
    password,
    firstName: first,
    lastName: "Palette",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  clerkIds.push(created.id);
}

/** Retries the shortcut until the page has hydrated and the palette is open. */
async function openPalette(page: Page) {
  const palette = page.getByTestId("command-palette");
  await expect(async () => {
    if (!(await palette.isVisible())) {
      await page.keyboard.press("ControlOrMeta+k");
    }
    await expect(palette).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20000 });
  await expect(page.getByTestId("command-palette-input")).toBeFocused();
  return palette;
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  await createUser(ownerEmail, "Pia");
  await createUser(otherEmail, "Oz");
  await captureSignedInState(browser, ownerEmail, ownerState);
});

test.afterAll(async () => {
  for (const id of clerkIds) {
    await client.users.deleteUser(id).catch(() => {});
  }
});

test("Cmd/Ctrl+K jumps to a session and to a settings page", async ({ page }) => {
  const created = await page.request.post("/api/sessions", {
    data: { title: sessionTitle },
  });
  expect(created.ok()).toBeTruthy();
  sessionId = ((await created.json()) as { session: { id: string } }).session.id;

  await page.goto("/settings/budget");
  await expect(page.getByTestId("command-palette-trigger")).toBeVisible();

  const palette = await openPalette(page);
  await expect(
    palette.getByTestId("command-palette-session").filter({ hasText: sessionTitle })
  ).toBeVisible();

  await page.getByTestId("command-palette-input").fill(`target ${stamp}`);
  await expect(palette.getByTestId("command-palette-session")).toHaveCount(1);
  await expect(palette.getByTestId("command-palette-page")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/sessions/${sessionId}$`));
  await expect(palette).toBeHidden();

  await openPalette(page);
  await page.getByTestId("command-palette-input").fill("policies");
  await expect(
    page.getByTestId("command-palette-page").filter({ hasText: "Policies" })
  ).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/policies$/);
});

test("palette opens from the composer and Escape returns focus", async ({ page }) => {
  await page.goto(`/sessions/${sessionId}`);
  const composer = page.getByPlaceholder("Message the session…");
  await expect(composer).toBeEditable({ timeout: 20000 });
  await composer.fill("draft text");

  await openPalette(page);
  await page.keyboard.type("bud");
  await expect(page.getByTestId("command-palette-input")).toHaveValue("bud");
  await expect(composer).toHaveValue("draft text");

  await page.keyboard.press("Escape");
  await expect(page.getByTestId("command-palette")).toBeHidden();
  await expect(composer).toBeFocused();

  await openPalette(page);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByTestId("command-palette")).toBeHidden();
});

test("Recent lists visited sessions and pages, minus the current page", async ({
  page,
}) => {
  await page.goto("/settings/agents");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some(
          (k) =>
            k.startsWith("mp-recent-items:") &&
            (localStorage.getItem(k) ?? "").includes('"/settings/agents"')
        )
      )
    )
    .toBe(true);
  await page.goto(`/sessions/${sessionId}`);
  await expect(page.getByPlaceholder("Message the session…")).toBeVisible({
    timeout: 20000,
  });

  await expect
    .poll(() =>
      page.evaluate(
        (id) =>
          Object.keys(localStorage).some((k) =>
            (localStorage.getItem(k) ?? "").includes(`"/sessions/${id}"`)
          ),
        sessionId
      )
    )
    .toBe(true);

  let palette = await openPalette(page);
  const recentOnSession = palette.getByTestId("command-palette-recent");
  await expect(recentOnSession.first()).toContainText("Agents");
  await expect(recentOnSession.filter({ hasText: sessionTitle })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.goto("/settings/budget");
  palette = await openPalette(page);
  const recentOnBudget = palette.getByTestId("command-palette-recent");
  await expect(recentOnBudget.first()).toContainText(sessionTitle);
  await expect(recentOnBudget.filter({ hasText: /^Budget/ })).toHaveCount(0);
  await expect(
    palette.locator('[cmdk-item][data-selected="true"]')
  ).toContainText(sessionTitle);
});

test("another user's palette never lists the session", async ({
  browser,
}: {
  browser: Browser;
}) => {
  const ctx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await ctx.newPage();
  await signInToSessions(page, otherEmail);
  await page.goto("/settings/budget");

  const palette = await openPalette(page);
  await expect(page.getByText("Loading sessions…")).toBeHidden();
  await page.getByTestId("command-palette-input").fill(`target ${stamp}`);
  await expect(palette.getByTestId("command-palette-session")).toHaveCount(0);
  await expect(palette.getByText("No matches.")).toBeVisible();
  await ctx.close();
});

test("sign-out clears this account's recent items and leaves another account's alone", async ({
  page,
}) => {
  await page.goto("/settings/budget");
  const ownKey = `mp-recent-items:${clerkIds[0]}`;
  const otherKey = "mp-recent-items:user_other_account";
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), ownKey))
    .toContain('"/settings/budget"');
  await page.evaluate(
    (key) => localStorage.setItem(key, JSON.stringify([{ href: "/settings/agents", at: 1 }])),
    otherKey
  );

  await page.getByTestId("account-switcher").click();
  await page.getByTestId("account-menu-sign-out").click();
  await expect(page).toHaveURL(/sign-in/, { timeout: 20000 });

  const remaining = await page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith("mp-recent-items:"))
  );
  expect(remaining).toEqual([otherKey]);
});
