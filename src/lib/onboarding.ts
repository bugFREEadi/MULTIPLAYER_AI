import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orgs, users } from "@/db/schema";
import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import {
  normalizeOnboardingStep,
  type OnboardingStep,
} from "@/lib/onboarding-shared";

export {
  isOnboardingStep,
  normalizeOnboardingStep,
  ONBOARDING_STEPS,
  type OnboardingStep,
} from "@/lib/onboarding-shared";

const STEP_ORDER: Record<OnboardingStep, number> = {
  workspace: 0,
  invite_team: 1,
  first_session: 2,
  done: 3,
};

export async function getCallerOrg(user: AppUser) {
  if (!user.orgId) {
    throw new AuthError("User has no organization", 400);
  }
  const [org] = await db
    .select()
    .from(orgs)
    .where(eq(orgs.id, user.orgId))
    .limit(1);
  if (!org) {
    throw new AuthError("Organization not found", 404);
  }
  return org;
}

/**
 * Rename caller's org only. Does not advance onboarding or mark complete.
 */
export async function renameCallerOrg(user: AppUser, name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AuthError("Workspace name is required", 400);
  }
  if (trimmed.length > 120) {
    throw new AuthError("Workspace name must be 120 characters or fewer", 400);
  }
  const org = await getCallerOrg(user);
  const [updated] = await db
    .update(orgs)
    .set({ name: trimmed })
    .where(eq(orgs.id, org.id))
    .returning();
  return updated;
}

/**
 * Advance Path B step. Never sets onboarding_completed_at (only completeOnboarding).
 * Allows same-step no-op and forward moves; blocks moving backward.
 */
export async function setOnboardingStep(
  user: AppUser,
  next: OnboardingStep
): Promise<AppUser> {
  if (user.onboardingCompletedAt) {
    throw new AuthError("Onboarding already completed", 400);
  }
  if (next === "done") {
    throw new AuthError("Use completeOnboarding to finish", 400);
  }

  const current = normalizeOnboardingStep(user.onboardingStep);
  if (STEP_ORDER[next] < STEP_ORDER[current]) {
    throw new AuthError("Cannot move onboarding backward", 400);
  }

  const [updated] = await db
    .update(users)
    .set({ onboardingStep: next })
    .where(eq(users.id, user.id))
    .returning();
  return updated;
}

/**
 * Finish Path B (after 3c create or skip). Path A already completed in I1.
 */
export async function completeOnboarding(user: AppUser): Promise<AppUser> {
  if (user.onboardingCompletedAt) {
    return user;
  }
  const [updated] = await db
    .update(users)
    .set({
      onboardingCompletedAt: new Date(),
      onboardingStep: "done",
    })
    .where(eq(users.id, user.id))
    .returning();
  return updated;
}

/**
 * 3a Save or Skip → invite_team. Optionally rename first.
 */
export async function finishWorkspaceStep(
  user: AppUser,
  opts: { name?: string | null; skip?: boolean }
): Promise<{ user: AppUser; orgName: string }> {
  let org = await getCallerOrg(user);
  if (!opts.skip && opts.name != null && opts.name.trim()) {
    org = await renameCallerOrg(user, opts.name);
  }
  const updated = await setOnboardingStep(user, "invite_team");
  return { user: updated, orgName: org.name };
}
