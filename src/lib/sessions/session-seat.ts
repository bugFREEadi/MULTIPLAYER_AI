import "server-only";

import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  controlRequests,
  guestInvites,
  sessionCollaboratorInvites,
  sessionMembers,
  sessions,
} from "@/db/schema";
import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { publishAccessRevoked, signalSessionAccess } from "@/lib/realtime";
import { appendSessionEvent } from "@/lib/sessions/events";
import { deleteSessionReadMarker } from "@/lib/sessions/read-marker";
import { canManageShare, getSessionAccess } from "@/lib/sessions/session-access";
import { listSessionMembers } from "@/lib/sessions/sessions";

const OWNER_LEAVE =
  "Transfer the Owner role before leaving this session.";
const OWNER_REMOVE =
  "The session Owner can't be removed. Transfer the Owner role first.";

async function dropSeat(sessionId: string, userId: string) {
  const [session] = await db
    .select({ controllerUserId: sessions.controllerUserId })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (session?.controllerUserId === userId) {
    const [owner] = await db
      .select({ userId: sessionMembers.userId })
      .from(sessionMembers)
      .where(
        and(
          eq(sessionMembers.sessionId, sessionId),
          eq(sessionMembers.role, "owner"),
          ne(sessionMembers.userId, userId)
        )
      )
      .limit(1);
    await db
      .update(sessions)
      .set({ controllerUserId: owner?.userId ?? null })
      .where(eq(sessions.id, sessionId));
  }

  await db
    .update(controlRequests)
    .set({ status: "cancelled", resolvedAt: new Date() })
    .where(
      and(
        eq(controlRequests.sessionId, sessionId),
        eq(controlRequests.requesterUserId, userId),
        eq(controlRequests.status, "pending")
      )
    );

  const deleted = await db
    .delete(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.userId, userId)
      )
    )
    .returning({ userId: sessionMembers.userId });
  if (deleted.length > 0) {
    await deleteSessionReadMarker(sessionId, userId);
  }
  return deleted.length > 0;
}

async function recordLoss(opts: {
  sessionId: string;
  actorId: string;
  targetUserId: string | null;
  via: "leave" | "remove" | "invite_revoke";
  inviteKind?: "guest" | "collaborator";
  inviteId?: string;
  seatRemoved: boolean;
}) {
  if (opts.seatRemoved) {
    await signalSessionAccess(opts.sessionId);
    if (opts.targetUserId) {
      await publishAccessRevoked({
        sessionId: opts.sessionId,
        targetUserId: opts.targetUserId,
        reason: "removed_from_session",
      });
    }
  }
  await appendSessionEvent({
    sessionId: opts.sessionId,
    eventType: "member_removed",
    actorId: opts.actorId,
    actorType: "human",
    payload: {
      target_user_id: opts.targetUserId,
      via: opts.via,
      ...(opts.inviteKind ? { invite_kind: opts.inviteKind } : {}),
      ...(opts.inviteId ? { invite_id: opts.inviteId } : {}),
    },
  });
}

export async function leaveSession(opts: {
  user: AppUser;
  sessionId: string;
  guestSessionId?: string | null;
}) {
  const access = await getSessionAccess(
    opts.user,
    opts.sessionId,
    opts.guestSessionId
  );
  if (!access.session || access.notFound) {
    throw new AuthError("Session not found", 404);
  }
  if (access.source !== "member" && access.source !== "guest") {
    throw new AuthError("You don't have a seat on this session.", 409);
  }
  if (!access.explicit) {
    throw new AuthError("You don't have a seat on this session.", 409);
  }
  if (access.explicit.role === "owner") {
    throw new AuthError(OWNER_LEAVE, 409);
  }

  const removed = await dropSeat(opts.sessionId, opts.user.id);
  if (!removed) {
    throw new AuthError("You don't have a seat on this session.", 409);
  }
  await recordLoss({
    sessionId: opts.sessionId,
    actorId: opts.user.id,
    targetUserId: opts.user.id,
    via: "leave",
    seatRemoved: true,
  });
}

export async function removeSessionMember(opts: {
  user: AppUser;
  sessionId: string;
  targetUserId: string;
  guestSessionId?: string | null;
}) {
  const access = await getSessionAccess(
    opts.user,
    opts.sessionId,
    opts.guestSessionId
  );
  if (!access.session || access.notFound) {
    throw new AuthError("Session not found", 404);
  }
  if (!canManageShare(access)) {
    throw new AuthError("Forbidden", 403);
  }
  if (opts.targetUserId === opts.user.id) {
    throw new AuthError(
      "You can't remove yourself. Leave the session instead.",
      400
    );
  }

  const [target] = await db
    .select({ role: sessionMembers.role })
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, opts.sessionId),
        eq(sessionMembers.userId, opts.targetUserId)
      )
    )
    .limit(1);
  if (!target) {
    throw new AuthError("Member not found", 404);
  }
  if (target.role === "owner") {
    throw new AuthError(OWNER_REMOVE, 409);
  }

  await dropSeat(opts.sessionId, opts.targetUserId);
  await recordLoss({
    sessionId: opts.sessionId,
    actorId: opts.user.id,
    targetUserId: opts.targetUserId,
    via: "remove",
    seatRemoved: true,
  });
  return listSessionMembers(opts.sessionId);
}

export async function revokeGuestInvite(opts: {
  user: AppUser;
  sessionId: string;
  inviteId: string;
  guestSessionId?: string | null;
}) {
  const access = await getSessionAccess(
    opts.user,
    opts.sessionId,
    opts.guestSessionId
  );
  if (!access.session || access.notFound) {
    throw new AuthError("Session not found", 404);
  }
  if (!canManageShare(access)) {
    throw new AuthError("Forbidden", 403);
  }

  const [invite] = await db
    .select({
      id: guestInvites.id,
      redeemedUserId: guestInvites.redeemedUserId,
    })
    .from(guestInvites)
    .where(
      and(
        eq(guestInvites.id, opts.inviteId),
        eq(guestInvites.sessionId, opts.sessionId)
      )
    )
    .limit(1);
  if (!invite) throw new AuthError("Invite not found", 404);

  await db.delete(guestInvites).where(eq(guestInvites.id, invite.id));
  let seatRemoved = false;
  if (invite.redeemedUserId) {
    seatRemoved = await dropSeat(opts.sessionId, invite.redeemedUserId);
  }
  await recordLoss({
    sessionId: opts.sessionId,
    actorId: opts.user.id,
    targetUserId: invite.redeemedUserId,
    via: "invite_revoke",
    inviteKind: "guest",
    inviteId: invite.id,
    seatRemoved,
  });
}

export async function revokeCollaboratorInvite(opts: {
  user: AppUser;
  sessionId: string;
  inviteId: string;
  guestSessionId?: string | null;
}) {
  const access = await getSessionAccess(
    opts.user,
    opts.sessionId,
    opts.guestSessionId
  );
  if (!access.session || access.notFound) {
    throw new AuthError("Session not found", 404);
  }
  if (!canManageShare(access)) {
    throw new AuthError("Forbidden", 403);
  }

  const [invite] = await db
    .select({
      id: sessionCollaboratorInvites.id,
      acceptedUserId: sessionCollaboratorInvites.acceptedUserId,
    })
    .from(sessionCollaboratorInvites)
    .where(
      and(
        eq(sessionCollaboratorInvites.id, opts.inviteId),
        eq(sessionCollaboratorInvites.sessionId, opts.sessionId)
      )
    )
    .limit(1);
  if (!invite) throw new AuthError("Invite not found", 404);

  await db
    .delete(sessionCollaboratorInvites)
    .where(eq(sessionCollaboratorInvites.id, invite.id));
  let seatRemoved = false;
  if (invite.acceptedUserId) {
    seatRemoved = await dropSeat(opts.sessionId, invite.acceptedUserId);
  }
  await recordLoss({
    sessionId: opts.sessionId,
    actorId: opts.user.id,
    targetUserId: invite.acceptedUserId,
    via: "invite_revoke",
    inviteKind: "collaborator",
    inviteId: invite.id,
    seatRemoved,
  });
}
