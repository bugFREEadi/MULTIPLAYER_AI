import type { SendBlockCode } from "@/lib/workspace-help";

export type ComposerAction =
  | "take_control"
  | "request_control"
  | "view_checkpoint"
  | "back_to_live"
  | "budget_settings"
  | null;

export type ComposerBlockState = {
  reason: SendBlockCode;
  sentence: string;
  action: ComposerAction;
  actionLabel: string | null;
};

export function resolveComposerState(input: {
  isReplaying: boolean;
  isStreaming: boolean;
  paused: boolean;
  canWrite: boolean;
  canSuggest: boolean;
  isController: boolean;
  role: string | null | undefined;
  controlMode: string | null | undefined;
  driverName: string | null;
  requiredRole: string | null;
  budgetBlocked: boolean;
  canManageBudget: boolean;
}): ComposerBlockState | null {
  if (input.isReplaying) {
    return {
      reason: "replay_mode",
      sentence: "You're viewing a past moment.",
      action: "back_to_live",
      actionLabel: "Back to live",
    };
  }
  if (input.isStreaming) {
    return {
      reason: "agent_running",
      sentence: "Agent is responding…",
      action: null,
      actionLabel: null,
    };
  }
  if (input.paused) {
    const who = input.requiredRole
      ? input.requiredRole.replaceAll("_", " ")
      : "the required role";
    return {
      reason: "paused_checkpoint",
      sentence: `Paused for approval — needs ${who} to resolve.`,
      action: "view_checkpoint",
      actionLabel: "View checkpoint",
    };
  }
  if (!input.canWrite && input.canSuggest) {
    return null;
  }
  if (!input.canWrite) {
    return {
      reason: "role_cannot_send",
      sentence: "View only",
      action: null,
      actionLabel: null,
    };
  }
  if (!input.isController) {
    const name = input.driverName ?? "Someone";
    const owner = input.role === "owner";
    const mode = input.controlMode ?? "request";
    if (owner || mode === "open") {
      return {
        reason: "not_controller",
        sentence: `${name} is driving.`,
        action: "take_control",
        actionLabel: "Take control",
      };
    }
    if (mode === "locked") {
      return {
        reason: "not_controller",
        sentence: `${name} is driving. Locked by Owner.`,
        action: null,
        actionLabel: null,
      };
    }
    return {
      reason: "not_controller",
      sentence: `${name} is driving.`,
      action: "request_control",
      actionLabel: "Request control",
    };
  }
  if (input.budgetBlocked) {
    return {
      reason: "budget_exceeded",
      sentence: "Budget limit reached.",
      action: input.canManageBudget ? "budget_settings" : null,
      actionLabel: input.canManageBudget ? "Budget settings" : null,
    };
  }
  return null;
}
