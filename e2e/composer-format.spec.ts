import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { captureSignedInState } from "./sign-in";

/**
 * A2 — composer editing: Shift+Enter for a newline, Enter to send, and the
 * Slack formatting shortcuts (bold, code block, ordered list).
 */
test.describe.configure({ mode: "serial", timeout: 180000 });

const secret = process.env.CLERK_SECRET_KEY;
test.skip(!secret, "CLERK_SECRET_KEY required");

const client = createClerkClient({ secretKey: secret! });
const stamp = Date.now();
const email = `composer.${stamp}+clerk_test@example.com`;
const authFile = "e2e/.auth/composer-format.json";
let clerkId = "";

// Playwright reads this when the worker starts, before beforeAll replaces it.
mkdirSync("e2e/.auth", { recursive: true });
writeFileSync(authFile, JSON.stringify({ cookies: [], origins: [] }));

test.use({ storageState: authFile });

async function openSession(page: Page, title: string) {
  const created = await page.request.post("/api/sessions", { data: { title } });
  expect(created.ok()).toBeTruthy();
  const id = ((await created.json()) as { session: { id: string } }).session.id;
  await page.goto(`/sessions/${id}`);
  const composer = page.getByPlaceholder("Message the session…");
  await expect(composer).toBeEditable({ timeout: 25000 });
  await composer.click();
  return { id, composer };
}

/** Selects a character range so a shortcut acts on it. */
async function select(composer: Locator, start: number, end: number) {
  await composer.evaluate(
    (el, [from, to]) => {
      const area = el as HTMLTextAreaElement;
      area.focus();
      area.setSelectionRange(from, to);
    },
    [start, end]
  );
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  const created = await client.users.createUser({
    emailAddress: [email],
    password: `Composer!${stamp}Aa1`,
    firstName: "Cora",
    lastName: "Composer",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  clerkId = created.id;
  await captureSignedInState(browser, email, authFile);
});

test.afterAll(async () => {
  if (clerkId) await client.users.deleteUser(clerkId).catch(() => {});
});

test("Shift+Enter breaks the line and Enter sends one message", async ({
  page,
}) => {
  const { id, composer } = await openSession(page, `Composer send ${stamp}`);

  await page.keyboard.type("line one");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("line two");
  await expect(composer).toHaveValue("line one\nline two");

  // Shift+Enter must not submit: the draft is still here and nothing was sent.
  const beforeSend = await page.request.get(`/api/sessions/${id}/events`);
  const existing = (await beforeSend.json()) as {
    events: Array<{ eventType: string }>;
  };
  expect(existing.events.filter((e) => e.eventType === "user_message")).toEqual(
    []
  );

  await page.keyboard.press("Enter");
  await expect(composer).toHaveValue("");

  await expect
    .poll(
      async () => {
        const res = await page.request.get(`/api/sessions/${id}/events`);
        const data = (await res.json()) as {
          events: Array<{ eventType: string; payload: { content?: string } }>;
        };
        return data.events
          .filter((e) => e.eventType === "user_message")
          .map((e) => e.payload.content);
      },
      { timeout: 20000 }
    )
    .toEqual(["line one\nline two"]);
});

test("bold, code block, and ordered list shortcuts rewrite the draft", async ({
  page,
}) => {
  const { composer } = await openSession(page, `Composer format ${stamp}`);

  await page.keyboard.type("first word");
  await select(composer, 0, 5);
  await page.keyboard.press("ControlOrMeta+b");
  await expect(composer).toHaveValue("**first** word");
  // The wrapped text stays selected, so the same shortcut unwraps it.
  await page.keyboard.press("ControlOrMeta+b");
  await expect(composer).toHaveValue("first word");

  await page.keyboard.press("ControlOrMeta+Shift+c");
  await expect(composer).toHaveValue("```\nfirst word\n```");
  await page.keyboard.press("ControlOrMeta+Shift+c");
  await expect(composer).toHaveValue("first word");

  await composer.fill("alpha\nbeta\ngamma");
  await select(composer, 0, "alpha\nbeta\ngamma".length);
  await page.keyboard.press("ControlOrMeta+Shift+Digit7");
  await expect(composer).toHaveValue("1. alpha\n2. beta\n3. gamma");
  await page.keyboard.press("ControlOrMeta+Shift+Digit7");
  await expect(composer).toHaveValue("alpha\nbeta\ngamma");
});

test("the composer grows with the draft and stops at its max height", async ({
  page,
}) => {
  const { composer } = await openSession(page, `Composer grow ${stamp}`);

  const oneLine = await composer.evaluate((el) => el.clientHeight);
  await composer.fill("a\nb\nc");
  await expect
    .poll(async () => composer.evaluate((el) => el.clientHeight))
    .toBeGreaterThan(oneLine);

  await composer.fill(Array.from({ length: 40 }, (_, i) => `row ${i}`).join("\n"));
  const capped = await composer.evaluate((el) => ({
    height: el.clientHeight,
    scrollable: el.scrollHeight > el.clientHeight,
  }));
  // max-h-40 is 10rem; the rest scrolls instead of pushing the timeline away.
  expect(capped.height).toBeLessThanOrEqual(160);
  expect(capped.scrollable).toBe(true);
});
