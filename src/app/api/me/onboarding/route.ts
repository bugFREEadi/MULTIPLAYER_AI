import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import {
  completeOnboarding,
  finishWorkspaceStep,
  getCallerOrg,
  isOnboardingStep,
  normalizeOnboardingStep,
  setOnboardingStep,
} from "@/lib/onboarding";
import { listSessionTemplates } from "@/lib/session-templates";

function templatePayload() {
  return listSessionTemplates().map((t) => ({
    id: t.id,
    label: t.label,
    description: t.description,
  }));
}

/**
 * GET /api/me/onboarding — Path B bootstrap (org name, step, templates).
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    if (!user.orgId) {
      throw new AuthError("User has no organization", 400);
    }
    const org = await getCallerOrg(user);
    if (user.onboardingCompletedAt) {
      return Response.json({
        completed: true,
        step: "done",
        org: { id: org.id, name: org.name },
        templates: templatePayload(),
      });
    }
    return Response.json({
      completed: false,
      step: normalizeOnboardingStep(user.onboardingStep),
      org: { id: org.id, name: org.name },
      templates: templatePayload(),
    });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * PATCH /api/me/onboarding
 * Actions:
 * - finish_workspace: 3a save/skip → invite_team (optional rename)
 * - advance: set step to invite_team | first_session (forward only)
 * - complete: mark onboarding done (3c finish or skip)
 */
export async function PATCH(request: Request) {
  try {
    const user = await requireAppUser();
    if (!user.orgId) {
      throw new AuthError("User has no organization", 400);
    }

    if (user.onboardingCompletedAt) {
      const org = await getCallerOrg(user);
      return Response.json({
        completed: true,
        step: "done",
        org: { id: org.id, name: org.name },
      });
    }

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      name?: unknown;
      skip?: unknown;
      step?: unknown;
    } | null;

    const action = body?.action;
    if (typeof action !== "string") {
      return Response.json({ error: "action is required" }, { status: 400 });
    }

    if (action === "finish_workspace") {
      const result = await finishWorkspaceStep(user, {
        name: typeof body?.name === "string" ? body.name : null,
        skip: Boolean(body?.skip),
      });
      return Response.json({
        completed: false,
        step: normalizeOnboardingStep(result.user.onboardingStep),
        org: { id: user.orgId, name: result.orgName },
      });
    }

    if (action === "advance") {
      if (
        !isOnboardingStep(body?.step) ||
        body.step === "done" ||
        body.step === "workspace"
      ) {
        return Response.json(
          { error: "step must be invite_team or first_session" },
          { status: 400 }
        );
      }
      const updated = await setOnboardingStep(user, body.step);
      const org = await getCallerOrg(updated);
      return Response.json({
        completed: false,
        step: normalizeOnboardingStep(updated.onboardingStep),
        org: { id: org.id, name: org.name },
      });
    }

    if (action === "complete") {
      const updated = await completeOnboarding(user);
      const org = await getCallerOrg(updated);
      return Response.json({
        completed: true,
        step: "done",
        org: { id: org.id, name: org.name },
      });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    return jsonError(error);
  }
}
