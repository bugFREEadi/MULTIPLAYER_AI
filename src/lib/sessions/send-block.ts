import "server-only";

import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { assertOrgBudgetAllowsNewWork } from "@/lib/budget";
import { requireSessionPermission } from "@/lib/rbac";
import type { SendBlockCode } from "@/lib/workspace-help";

export type SendBlock = {
  reason: SendBlockCode;
  message: string;
  status: number;
  meta: Record<string, unknown>;
};

function block(
  reason: SendBlockCode,
  message: string,
  status: number,
  meta: Record<string, unknown> = {}
): SendBlock {
  return { reason, message, status, meta };
}

/** Map an existing AuthError into a send block. Null means leave the error alone. */
export function classifySendBlock(error: AuthError): SendBlock | null {
  const message = error.message;
  if (error.status === 403 && message.includes("not a member of this session")) {
    return block(
      "not_member",
      "You no longer have access to this session.",
      error.status
    );
  }
  if (error.status === 403 && message.includes("cannot perform 'user_message.write'")) {
    return block(
      "role_cannot_send",
      "Your role can view this session but cannot send messages.",
      403
    );
  }
  if (error.status === 409 && message.includes("paused pending checkpoint")) {
    return block(
      "paused_checkpoint",
      "Session paused pending checkpoint resolution.",
      409
    );
  }
  if (
    error.status === 403 &&
    message === "Forbidden: only the current controller can perform this action"
  ) {
    return block(
      "not_controller",
      "Someone else is driving this session.",
      403
    );
  }
  if (error.status === 402 && message.includes("budget")) {
    return block("budget_exceeded", message, 402);
  }
  return null;
}

/** Writes that must not land on a completed session. */
export function completedSessionError(): AuthError {
  return new AuthError("This session is completed.", 409, {
    code: "completed",
    details: { cannotSend: true, meta: {} },
  });
}

export function assertSessionAcceptsActivity(session: { status: string }) {
  if (session.status === "completed") {
    throw completedSessionError();
  }
}

export function rethrowSendBlock(error: unknown): never {
  if (error instanceof AuthError) {
    const mapped = classifySendBlock(error);
    if (mapped) {
      throw new AuthError(mapped.message, mapped.status, {
        code: mapped.reason,
        details: { cannotSend: true, meta: mapped.meta },
      });
    }
  }
  throw error;
}

/**
 * Gates a user_message / agent turn: membership, role, pause, controller, budget.
 * Status codes stay the same; the JSON body is { error: "cannot_send", reason, message, meta }.
 */
export async function assertCanSendUserMessage(
  user: AppUser,
  sessionId: string,
  guestSessionId?: string | null
) {
  try {
    const access = await requireSessionPermission(
      user,
      sessionId,
      "user_message.write",
      guestSessionId
    );
    assertSessionAcceptsActivity(access.session);
    const { assertIsController } = await import("@/lib/sessions/session-control");
    await assertIsController(sessionId, user.id);
    await assertOrgBudgetAllowsNewWork(access.session.orgId);
    return access;
  } catch (error) {
    rethrowSendBlock(error);
  }
}
