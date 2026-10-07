import { AuthError } from "@/lib/auth-error";
import type { AppUser, ActorContext } from "@/lib/auth";
import { assertSessionNotPausedForWrites } from "@/lib/checkpoints/checkpoints";
import {
  isRole,
  roleHasCapability,
  SESSION_ACTION_CAPABILITY,
  type SessionActionFromPermissions,
  type Role,
} from "@/lib/permissions";
import {
  requireSessionAccess,
  type MembershipRow,
  type SessionRow,
} from "@/lib/sessions/sessions";

/**
 * Mutating actions that must pass through {@link requireSessionPermission}.
 * Role eligibility is sourced from {@link ROLE_CAPABILITIES} in permissions.ts.
 * Runtime conditions (controller, mode, policy) are enforced in route/control libs.
 */
export type SessionAction = SessionActionFromPermissions;

export type SessionRole = Role;

export function isSessionRole(role: string): role is SessionRole {
  return isRole(role);
}

export function roleAllows(role: string, action: SessionAction): boolean {
  const capability = SESSION_ACTION_CAPABILITY[action];
  return roleHasCapability(role, capability);
}

const PAUSED_BLOCKED_ACTIONS = new Set<SessionAction>([
  "user_message.write",
  "suggestion.write",
  "suggestion.resolve",
  "checkpoint.raise_manual",
]);

export function assertSessionPermission(
  membership: MembershipRow,
  action: SessionAction
): void {
  // Guests never take control — even if their invite role is reviewer.
  if (membership.isGuest && action === "session.take_control") {
    throw new AuthError(
      "Forbidden: guest collaborators cannot take pilot control",
      403
    );
  }
  if (!roleAllows(membership.role, action)) {
    const code =
      action === "user_message.write"
        ? "role_cannot_send"
        : action === "suggestion.write"
          ? "role_cannot_suggest"
          : action === "session.take_control"
            ? "role_cannot_take_control"
            : undefined;
    throw new AuthError(
      `Forbidden: role '${membership.role}' cannot perform '${action}'`,
      403,
      code ? { code } : undefined
    );
  }
}

export async function requireSessionPermission(
  user: AppUser,
  sessionId: string,
  action: SessionAction,
  guestSessionId?: string | null
): Promise<{ session: SessionRow; membership: MembershipRow }> {
  const { session, membership } = await requireSessionAccess(
    user,
    sessionId,
    guestSessionId
  );
  assertSessionPermission(membership, action);
  if (PAUSED_BLOCKED_ACTIONS.has(action)) {
    assertSessionNotPausedForWrites(session);
  }
  return { session, membership };
}

export async function requireActorSessionPermission(
  actor: ActorContext,
  sessionId: string,
  action: SessionAction
) {
  return requireSessionPermission(
    actor.user,
    sessionId,
    action,
    actor.guestSessionId
  );
}

export function permissionsForRole(
  role: string,
  opts?: { isGuest?: boolean | null }
) {
  const isGuest = Boolean(opts?.isGuest);
  return {
    canWriteUserMessage: roleAllows(role, "user_message.write"),
    canPostSuggestion: roleAllows(role, "suggestion.write"),
    canResolveSuggestion: roleAllows(role, "suggestion.resolve"),
    canManageMembers: roleAllows(role, "members.manage"),
    canCompleteSession: roleAllows(role, "session.complete"),
    canReopenSession: roleAllows(role, "session.reopen"),
    // Guests must never take control, regardless of invite role.
    canTakeControl: !isGuest && roleAllows(role, "session.take_control"),
    canRaiseManualCheckpoint: roleAllows(role, "checkpoint.raise_manual"),
    canBranch: roleAllows(role, "session.branch"),
    canMerge: roleAllows(role, "session.merge"),
    canGenerateHandoff: roleAllows(role, "session.handoff"),
  };
}
