import type { AppUser } from "@/lib/auth";
import {
  getSessionControlState,
  takeControl,
} from "@/lib/sessions/session-control";
import { requireSessionPermission } from "@/lib/rbac";
import { listSessionMembers } from "@/lib/sessions/sessions";

/**
 * Shared implementation for POST control/take and POST take-control alias.
 */
export async function postTakeControlAction(opts: {
  user: AppUser;
  sessionId: string;
  expectedControllerUserId?: string | null;
}) {
  const { membership } = await requireSessionPermission(
    opts.user,
    opts.sessionId,
    "session.take_control"
  );

  const event = await takeControl({
    sessionId: opts.sessionId,
    actor: opts.user,
    actorRole: membership.role,
    expectedControllerUserId: opts.expectedControllerUserId,
  });

  const [members, control] = await Promise.all([
    listSessionMembers(opts.sessionId),
    getSessionControlState(opts.sessionId, opts.user.id),
  ]);

  return { members, event, control };
}

export function parseExpectedControllerUserId(
  body: { expectedControllerUserId?: unknown } | null
): string | null | undefined {
  if (!body || !("expectedControllerUserId" in body)) {
    return undefined;
  }
  if (body.expectedControllerUserId === null) return null;
  if (typeof body.expectedControllerUserId === "string") {
    return body.expectedControllerUserId;
  }
  return undefined;
}
