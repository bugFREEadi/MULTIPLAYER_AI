export const ONBOARDING_STEPS = [
  "workspace",
  "invite_team",
  "first_session",
  "done",
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export function normalizeOnboardingStep(
  step: string | null | undefined
): OnboardingStep {
  if (
    step === "invite_team" ||
    step === "first_session" ||
    step === "done" ||
    step === "workspace"
  ) {
    return step;
  }
  return "workspace";
}

export function isOnboardingStep(value: unknown): value is OnboardingStep {
  return (
    typeof value === "string" &&
    (ONBOARDING_STEPS as readonly string[]).includes(value)
  );
}
