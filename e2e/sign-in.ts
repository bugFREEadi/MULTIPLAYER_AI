import { expect, type Page } from "@playwright/test";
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
