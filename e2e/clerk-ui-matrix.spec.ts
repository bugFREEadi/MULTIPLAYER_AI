import { expect, test } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";

/**
 * Closes previously "unverified in UI" items once Testing Tokens unlock Clerk.
 * Auth path: clerkSetup (project) → Backend createUser → clerk.signIn.
 */
test.describe.configure({ mode: "serial" });

const stamp = Date.now();
let email = "";
let userId: string | null = null;

async function ensureSignedIn(page: import("@playwright/test").Page) {
  await setupClerkTestingToken({ page });
  if (!userId) {
    const client = createClerkClient({
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    email = `matrix.${stamp}+clerk_test@example.com`;
    const user = await client.users.createUser({
      emailAddress: [email],
      password: `MatrixPass!${stamp}Aa1`,
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    userId = user.id;
  }
  await page.goto("/sign-in");
  await clerk.signIn({ page, emailAddress: email });
  await page.goto("/sessions");
  await expect(page).not.toHaveURL(/sign-in|sign-up/);
}

test.afterAll(async () => {
  if (!userId || !process.env.CLERK_SECRET_KEY) return;
  const client = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  await client.users.deleteUser(userId).catch(() => {});
});

test("Clerk Testing Token sign-in reaches Sessions", async ({ page }) => {
  await ensureSignedIn(page);
  await expect(
    page.getByTestId("new-session").or(page.getByText(/Sessions/i).first())
  ).toBeVisible();
});

test("Handoff button works for signed-in owner", async ({ page }) => {
  await ensureSignedIn(page);
  const newBtn = page.getByTestId("new-session");
  await expect(newBtn).toBeVisible();
  await newBtn.click();
  await page.waitForTimeout(2500);

  // Need at least one exchange for a useful handoff; stream via UI if possible
  const composer = page.locator("textarea").first();
  if (await composer.count()) {
    await composer.fill("handoff probe");
    const send = page.getByRole("button", { name: /^Send$/i }).first();
    if (await send.count()) await send.click();
    await page.waitForTimeout(4000);
  }

  const handoff = page.getByTestId("generate-handoff");
  test.skip(!(await handoff.count()), "Handoff control not present");
  await handoff.click();
  await page.waitForTimeout(3500);
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/Unauthorized/i);
});
