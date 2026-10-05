import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { FlashBanner } from "@/components/flash-banner";
import { ensureAppUserRow } from "@/lib/auth";
import { consumeFlash } from "@/lib/flash";
import {
  getCallerOrg,
  normalizeOnboardingStep,
  type OnboardingStep,
} from "@/lib/onboarding/onboarding";
import { listSessionTemplates } from "@/lib/sessions/session-templates";
import OnboardingClient from "./onboarding-client";

/**
 * Path B only. Path A users have onboarding_completed_at and never stay here.
 */
export default async function OnboardingPage() {
  await auth.protect();

  const user = await ensureAppUserRow();
  if (user.onboardingCompletedAt) {
    redirect("/sessions");
  }
  if (!user.activeOrgId) {
    redirect("/post-auth");
  }

  const flash = await consumeFlash();
  const org = await getCallerOrg(user);
  const step = normalizeOnboardingStep(user.onboardingStep);
  const initialStep: Exclude<OnboardingStep, "done"> =
    step === "done" ? "first_session" : step;

  const templates = listSessionTemplates().map((t) => ({
    id: t.id,
    label: t.label,
    description: t.description,
  }));

  return (
    <>
      {flash?.kind === "invite_expired" ? (
        <FlashBanner
          message={`Your invite to ${flash.orgName} expired. Ask them for a new link, or continue setting up your own workspace.`}
        />
      ) : null}
      <OnboardingClient
        initialStep={initialStep}
        initialOrgName={org.name}
        templates={templates}
      />
    </>
  );
}
