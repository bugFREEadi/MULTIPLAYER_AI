import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { captureSignedInState } from "./sign-in";

/**
 * A2 — markdown rendering for message bodies. Covers what the composer
 * shortcuts produce, what a model reply will contain, and that neither one
 * can inject markup.
 */
test.describe.configure({ mode: "serial", timeout: 180000 });

const secret = process.env.CLERK_SECRET_KEY;
test.skip(!secret, "CLERK_SECRET_KEY required");

const client = createClerkClient({ secretKey: secret! });
const stamp = Date.now();
const email = `markdown.${stamp}+clerk_test@example.com`;
const authFile = "e2e/.auth/message-markdown.json";
let clerkId = "";

mkdirSync("e2e/.auth", { recursive: true });
writeFileSync(authFile, JSON.stringify({ cookies: [], origins: [] }));

test.use({ storageState: authFile });

/** Creates a session, appends `content` as a user message, and opens it. */
async function sessionWith(page: Page, title: string, content: string) {
  const created = await page.request.post("/api/sessions", { data: { title } });
  expect(created.ok()).toBeTruthy();
  const id = ((await created.json()) as { session: { id: string } }).session.id;

  const posted = await page.request.post(`/api/sessions/${id}/events`, {
    data: { event_type: "user_message", payload: { content } },
  });
  expect(posted.ok()).toBeTruthy();

  await page.goto(`/sessions/${id}`);
  // Mock mode echoes the message back, so both bubbles carry the same markdown.
  await expect(page.getByTestId("message-text")).toHaveCount(2, {
    timeout: 25000,
  });
  return id;
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  const created = await client.users.createUser({
    emailAddress: [email],
    password: `Markdown!${stamp}Aa1`,
    firstName: "Mara",
    lastName: "Markdown",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  clerkId = created.id;
  await captureSignedInState(browser, email, authFile);
});

test.afterAll(async () => {
  if (clerkId) await client.users.deleteUser(clerkId).catch(() => {});
});

test("bold, lists, inline code, and fences render in both bubbles", async ({
  page,
}) => {
  await sessionWith(
    page,
    `Markdown render ${stamp}`,
    [
      "Deploy is **urgent** and uses `npm run build` today",
      "",
      "1. drain traffic",
      "2. roll the pods",
      "",
      "```",
      "const timeout = 30;",
      "```",
    ].join("\n")
  );

  const bodies = page.getByTestId("message-text");
  // The user message and the echoed agent reply both render, so every
  // assertion below expects two of each element.
  await expect(bodies.locator("strong", { hasText: "urgent" })).toHaveCount(2);
  await expect(bodies.locator("ol > li")).toHaveCount(4);
  await expect(bodies.locator("pre > code")).toHaveCount(2);
  await expect(bodies.locator("pre > code").first()).toContainText(
    "const timeout = 30;"
  );

  // `npm run build` is inline code, not a fenced block.
  const inline = bodies.locator("code", { hasText: "npm run build" }).first();
  await expect(inline).toBeVisible();
  expect(
    await inline.evaluate((el) => el.parentElement?.tagName.toLowerCase())
  ).not.toBe("pre");

  // Shift+Enter newlines survive: the two list items are separate lines.
  await expect(bodies.locator("ol > li").first()).toHaveText("drain traffic");
});

test("single newlines render as line breaks", async ({ page }) => {
  await sessionWith(page, `Markdown breaks ${stamp}`, "line one\nline two");

  const first = page.getByTestId("message-text").first();
  await expect(first.locator("br")).toHaveCount(1);
  expect(await first.innerText()).toBe("line one\nline two");
});

test("markup in a message stays inert", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __alerted?: boolean }).__alerted = false;
    window.alert = () => {
      (window as unknown as { __alerted?: boolean }).__alerted = true;
    };
  });
  // Each payload sits mid-paragraph, where the tags are inline HTML and the
  // links still parse — the case where sanitizing actually has to do work.
  await sessionWith(
    page,
    `Markdown xss ${stamp}`,
    [
      "Check <script>window.alert(1)</script> here",
      "",
      'Also <img src=x onerror="window.alert(1)"> inline',
      "",
      "Try [click](javascript:alert(1)) now",
      "",
      "And [also](data:text/html,<script>alert(1)</script>) too",
      "",
      "Plus [safe](https://example.com/ok) last",
    ].join("\n")
  );

  const bodies = page.getByTestId("message-text");

  // No markup was created from the message text.
  await expect(bodies.locator("script")).toHaveCount(0);
  await expect(bodies.locator("img")).toHaveCount(0);
  await expect(bodies.locator('a[href^="javascript"]')).toHaveCount(0);
  await expect(bodies.locator('a[href^="data:"]')).toHaveCount(0);

  // Unsafe links keep their text but are no longer links.
  await expect(bodies.first()).toContainText("Try click now");
  await expect(bodies.locator("a", { hasText: "click" })).toHaveCount(0);
  await expect(bodies.locator("a", { hasText: "also" })).toHaveCount(0);

  // The safe link survives and opens detached from this tab.
  const safe = bodies.locator('a[href="https://example.com/ok"]').first();
  await expect(safe).toHaveText("safe");
  await expect(safe).toHaveAttribute("target", "_blank");
  await expect(safe).toHaveAttribute("rel", "noopener noreferrer");

  // The tags show as the characters the author typed.
  await expect(bodies.first()).toContainText("<script>window.alert(1)</script>");
  await expect(bodies.first()).toContainText("<img src=x");

  expect(
    await page.evaluate(
      () => (window as unknown as { __alerted?: boolean }).__alerted
    )
  ).toBe(false);
});

test("a raw tag at the start of a line renders as literal text", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __alerted?: boolean }).__alerted = false;
    window.alert = () => {
      (window as unknown as { __alerted?: boolean }).__alerted = true;
    };
  });
  // A pasted tag at the start of a line opens a CommonMark HTML block, so the
  // rest of the message is literal text rather than parsed markdown. Still
  // inert, and worth pinning down because it is the likely paste shape.
  await sessionWith(
    page,
    `Markdown raw block ${stamp}`,
    '<img src=x onerror="window.alert(1)">\n[safe](https://example.com/ok)'
  );

  const bodies = page.getByTestId("message-text");
  await expect(bodies.locator("img")).toHaveCount(0);
  await expect(bodies.locator("script")).toHaveCount(0);
  await expect(bodies.first()).toContainText('<img src=x onerror="');
  expect(
    await page.evaluate(
      () => (window as unknown as { __alerted?: boolean }).__alerted
    )
  ).toBe(false);
});

test("a long code line scrolls inside the block", async ({ page }) => {
  await sessionWith(
    page,
    `Markdown overflow ${stamp}`,
    ["```", `const value = "${"y".repeat(400)}";`, "```"].join("\n")
  );

  const pre = page.getByTestId("message-text").first().locator("pre");
  const box = await pre.evaluate((el) => {
    const bubble = el.closest("[data-testid='message-text']")
      ?.parentElement as HTMLElement;
    const timeline = el.closest("ul") as HTMLElement;
    return {
      // The long line scrolls inside the block.
      preScrolls: el.scrollWidth > el.clientWidth,
      // Nothing above it overflows: not the bubble, not the timeline.
      bubbleOverflows: bubble.scrollWidth > bubble.clientWidth + 1,
      timelineOverflows: timeline.scrollWidth > timeline.clientWidth + 1,
      bubbleWidth: bubble.getBoundingClientRect().width,
      preFitsBubble:
        el.getBoundingClientRect().right <=
        bubble.getBoundingClientRect().right + 1,
    };
  });

  expect(box.preScrolls).toBe(true);
  expect(box.bubbleOverflows).toBe(false);
  expect(box.timelineOverflows).toBe(false);
  expect(box.preFitsBubble).toBe(true);
  // The bubble keeps its max-w-[min(80%,34rem)] cap rather than stretching.
  expect(box.bubbleWidth).toBeLessThanOrEqual(34 * 16 + 1);
});
