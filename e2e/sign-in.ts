import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { expect, type Browser, type Page } from "@playwright/test";
import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";

/**
 * Sign in a fresh Clerk user and land on /sessions.
 *
 * The proxy sends anyone with a null onboarding_completed_at to /onboarding.
 * PATCH /api/me/onboarding { action: "complete" } is the same flag the product
 * sets on skip, and requireAppUser provisions the personal workspace first.
 * Repeat calls are a no-op once that timestamp is set.
 */
export async function signInToSessions(page: Page, email: string) {
  await setupClerkTestingToken({ page });
  await page.goto("/sign-in");
  await clerk.signIn({ page, emailAddress: email });

  const done = await page.request.patch("/api/me/onboarding", {
    data: { action: "complete" },
  });
  expect(done.ok(), `onboarding complete failed: ${done.status()}`).toBeTruthy();

  await page.goto("/sessions");
  await expect(page).not.toHaveURL(/sign-in|sign-up|\/onboarding/);
}

/**
 * Sign in once and write the cookies to disk. Later tests in the same file
 * load that file via `test.use({ storageState })` instead of calling Clerk
 * again. Specs that need a second user still sign that user in themselves.
 */
export async function captureSignedInState(
  browser: Browser,
  email: string,
  file: string
) {
  mkdirSync(dirname(file), { recursive: true });
  // An empty state, so this sign-in does not try to load the file it is
  // about to write. test.use({ storageState }) otherwise applies to every
  // context opened from this file, including this one.
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await signInToSessions(page, email);
  await context.storageState({ path: file });
  await context.close();
}
