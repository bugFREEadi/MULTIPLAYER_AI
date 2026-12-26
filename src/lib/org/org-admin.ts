/**
 * Organization settings — Team organization management (Part 2).
 * Org role: Owner · Admin · Member. Never touches guests.
 * Never reads/writes users.org_id — uses org_memberships + active_org_id.
 */
import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  controlRequests,
  orgAuditEvents,
  orgInvites,
  orgMemberships,
  orgs,
  sessionMembers,
  sessions,
  users,
} from "@/db/schema";
import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { appendSessionEvent } from "@/lib/sessions/events";
import { deleteSessionReadMarker } from "@/lib/sessions/read-marker";
import {
  createOrgInvite,
  listOrgInvites,
} from "@/lib/org/org-invites";
import {
  getOrgMembership,
  isPersonalOrg,
  type OrgRole,
  type OrgRow,
} from "@/lib/org/workspace";
import { publishAccessRevoked, signalSessionAccess } from "@/lib/realtime";

export type OrgAuditAction =
  | "org_renamed"
  | "member_invited"
  | "invite_revoked"
  | "member_joined"
  | "member_role_changed"
  | "member_removed"
  | "member_left"
  | "ownership_transferred";

export async function requireOrgAccess(
  user: AppUser,
  orgId: string
): Promise<{ org: OrgRow; membership: typeof orgMemberships.$inferSelect }> {
  const [org] = await db.select().from(orgs).where(eq(orgs.id, orgId)).limit(1);
  if (!org) throw new AuthError("Organization not found", 404);
  const membership = await getOrgMembership(orgId, user.id);
  if (!membership) {
    throw new AuthError("Not a member of this organization", 403, {
      code: "NOT_ORG_MEMBER",
    });
  }
  return { org, membership };
}

export async function recordOrgAudit(opts: {
  orgId: string;
  actorUserId: string | null;
  action: OrgAuditAction;
  targetUserId?: string | null;
  payload?: Record<string, unknown>;
}) {
  await db.insert(orgAuditEvents).values({
    orgId: opts.orgId,
    actorUserId: opts.actorUserId,
    action: opts.action,
    targetUserId: opts.targetUserId ?? null,
    payload: opts.payload ?? {},
  });
}

export async function listOrgAuditEvents(orgId: string, limit = 20) {
  return db
    .select({
      id: orgAuditEvents.id,
      action: orgAuditEvents.action,
      actorUserId: orgAuditEvents.actorUserId,
      targetUserId: orgAuditEvents.targetUserId,
      payload: orgAuditEvents.payload,
      createdAt: orgAuditEvents.createdAt,
      actorName: users.name,
      actorEmail: users.email,
    })
    .from(orgAuditEvents)
    .leftJoin(users, eq(users.id, orgAuditEvents.actorUserId))
    .where(eq(orgAuditEvents.orgId, orgId))
    .orderBy(desc(orgAuditEvents.createdAt))
    .limit(limit);
}

export async function renameOrganization(opts: {
  actor: AppUser;
  orgId: string;
  name: string;
}) {
  const { org, membership } = await requireOrgAccess(opts.actor, opts.orgId);
  if (membership.orgRole !== "owner" && membership.orgRole !== "admin") {
    throw new AuthError("Forbidden: only Owner or Admin can rename", 403);
  }
  const trimmed = opts.name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    throw new AuthError("Name must be 2–60 characters", 400);
  }
  const [updated] = await db
    .update(orgs)
    .set({ name: trimmed })
    .where(eq(orgs.id, org.id))
    .returning();
  await recordOrgAudit({
    orgId: org.id,
    actorUserId: opts.actor.id,
    action: "org_renamed",
    payload: { from: org.name, to: trimmed },
  });
  return updated;
}

export type OrgMemberPublic = {
  userId: string;
  name: string | null;
  email: string | null;
  orgRole: OrgRole;
  joinedAt: string | null;
  lastActiveAt: string | null;
  isYou: boolean;
};

export async function listOrgMembers(opts: {
  actor: AppUser;
  orgId: string;
  search?: string;
}): Promise<OrgMemberPublic[]> {
  const { org } = await requireOrgAccess(opts.actor, opts.orgId);
  if (isPersonalOrg(org)) {
    throw new AuthError("Personal workspace has no member list", 409, {
      code: "PERSONAL_ORG",
    });
  }

  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      orgRole: orgMemberships.orgRole,
      joinedAt: orgMemberships.joinedAt,
      clerkId: users.clerkId,
    })
    .from(orgMemberships)
    .innerJoin(users, eq(users.id, orgMemberships.userId))
    .where(eq(orgMemberships.orgId, opts.orgId))
    .orderBy(asc(users.name), asc(users.email));

  // Guests never appear (clerkId guest:…)
  const filtered = rows.filter((r) => !r.clerkId.startsWith("guest:"));

  const { getLastActive } = await import("@/lib/last-active");
  const lastPairs = await Promise.all(
    filtered.map(async (r) => [r.userId, await getLastActive(r.userId, opts.orgId)] as const)
  );
  const lastMap = new Map<string, Date | null>(lastPairs);

  let members: OrgMemberPublic[] = filtered.map((r) => ({
    userId: r.userId,
    name: r.name,
    email: r.email,
    orgRole: (r.orgRole as OrgRole) || "member",
    joinedAt: r.joinedAt?.toISOString() ?? null,
    lastActiveAt: lastMap.get(r.userId)?.toISOString() ?? null,
    isYou: r.userId === opts.actor.id,
  }));

  const q = opts.search?.trim().toLowerCase();
  if (q) {
    members = members.filter(
      (m) =>
        (m.name ?? "").toLowerCase().includes(q) ||
        (m.email ?? "").toLowerCase().includes(q)
    );
  }
  return members;
}

function assertCanChangeRole(
  actorRole: string,
  targetRole: string,
  newRole: OrgRole,
  isSelf: boolean
) {
  if (isSelf) {
    throw new AuthError("Cannot change your own org role here", 403);
  }
  if (newRole === "owner") {
    throw new AuthError("Use transfer-ownership to make someone Owner", 400);
  }
  if (actorRole === "owner") {
    if (newRole !== "admin" && newRole !== "member") {
      throw new AuthError("orgRole must be admin or member", 400);
    }
    return;
  }
  if (actorRole === "admin") {
    if (targetRole !== "member") {
      throw new AuthError(
        "Forbidden: Admin cannot change Owner or other Admins",
        403
      );
    }
    if (newRole !== "member") {
      throw new AuthError("Forbidden: Admin cannot promote to Admin", 403);
    }
    return;
  }
  throw new AuthError("Forbidden", 403);
}

/** Every session in the org. Implicit viewers have no seat row to target. */
async function signalOrgSessions(orgId: string) {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.orgId, orgId));
  await Promise.all(rows.map((row) => signalSessionAccess(row.id)));
}

export async function changeOrgMemberRole(opts: {
  actor: AppUser;
  orgId: string;
  targetUserId: string;
  orgRole: OrgRole;
}) {
  const { org, membership } = await requireOrgAccess(opts.actor, opts.orgId);
  if (isPersonalOrg(org)) {
    throw new AuthError("Cannot change roles in a Personal workspace", 409);
  }
  const target = await getOrgMembership(opts.orgId, opts.targetUserId);
  if (!target) throw new AuthError("Member not found", 404);

  assertCanChangeRole(
    membership.orgRole,
    target.orgRole,
    opts.orgRole,
    opts.targetUserId === opts.actor.id
  );

  const [updated] = await db
    .update(orgMemberships)
    .set({ orgRole: opts.orgRole })
    .where(
      and(
        eq(orgMemberships.orgId, opts.orgId),
        eq(orgMemberships.userId, opts.targetUserId)
      )
    )
    .returning();

  await recordOrgAudit({
    orgId: opts.orgId,
    actorUserId: opts.actor.id,
    action: "member_role_changed",
    targetUserId: opts.targetUserId,
    payload: { from: target.orgRole, to: opts.orgRole },
  });
  await signalOrgSessions(opts.orgId);
  return updated;
}

export async function getMemberRemovalImpact(opts: {
  orgId: string;
  userId: string;
}) {
  const driving = await db
    .select({ id: sessions.id, title: sessions.title })
    .from(sessions)
    .where(
      and(
        eq(sessions.orgId, opts.orgId),
        eq(sessions.controllerUserId, opts.userId)
      )
    );
  const owned = await db
    .select({ id: sessions.id, title: sessions.title })
    .from(sessions)
    .innerJoin(
      sessionMembers,
      and(
        eq(sessionMembers.sessionId, sessions.id),
        eq(sessionMembers.userId, opts.userId),
        eq(sessionMembers.role, "owner")
      )
    )
    .where(eq(sessions.orgId, opts.orgId));
  return {
    drivingCount: driving.length,
    ownedCount: owned.length,
    drivingSessions: driving,
    ownedSessions: owned,
  };
}

async function getOrgOwnerUserId(orgId: string): Promise<string> {
  const [m] = await db
    .select()
    .from(orgMemberships)
    .where(
      and(eq(orgMemberships.orgId, orgId), eq(orgMemberships.orgRole, "owner"))
    )
    .limit(1);
  if (!m) throw new AuthError("Team organization has no Owner", 500);
  return m.userId;
}

async function personalOrgIdFor(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ orgId: orgMemberships.orgId })
    .from(orgMemberships)
    .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
    .where(
      and(
        eq(orgMemberships.userId, userId),
        eq(orgs.kind, "personal"),
        eq(orgMemberships.orgRole, "owner")
      )
    )
    .limit(1);
  return row?.orgId ?? null;
}

/**
 * Removal / leave effects — one logical transaction scoped to this org.
 */
export async function removeOrgMember(opts: {
  actor: AppUser;
  orgId: string;
  targetUserId: string;
  reason: "member_removed" | "member_left";
}) {
  const { org, membership } = await requireOrgAccess(opts.actor, opts.orgId);
  if (isPersonalOrg(org)) {
    throw new AuthError("Cannot remove members from a Personal workspace", 409);
  }

  const target = await getOrgMembership(opts.orgId, opts.targetUserId);
  if (!target) throw new AuthError("Member not found", 404);

  const leavingSelf = opts.targetUserId === opts.actor.id;

  if (opts.reason === "member_left") {
    if (membership.orgRole === "owner") {
      throw new AuthError(
        "Owner cannot leave until they transfer ownership",
        409,
        { code: "OWNER_MUST_TRANSFER" }
      );
    }
    if (!leavingSelf) {
      throw new AuthError("Leave only applies to yourself", 400);
    }
  } else {
    // Remove
    if (leavingSelf) {
      throw new AuthError("Cannot remove yourself — use Leave", 400);
    }
    if (membership.orgRole === "owner") {
      // can remove anyone except self (already checked)
    } else if (membership.orgRole === "admin") {
      if (target.orgRole !== "member") {
        throw new AuthError(
          "Forbidden: Admin can only remove Members",
          403
        );
      }
    } else {
      throw new AuthError("Forbidden", 403);
    }
    if (target.orgRole === "owner") {
      throw new AuthError("Cannot remove the Owner — transfer first", 409);
    }
  }

  const orgOwnerId = await getOrgOwnerUserId(opts.orgId);
  const impact = await getMemberRemovalImpact({
    orgId: opts.orgId,
    userId: opts.targetUserId,
  });

  // Session effects
  const memberSessions = await db
    .select({
      sessionId: sessionMembers.sessionId,
      role: sessionMembers.role,
      controllerUserId: sessions.controllerUserId,
    })
    .from(sessionMembers)
    .innerJoin(sessions, eq(sessions.id, sessionMembers.sessionId))
    .where(
      and(
        eq(sessionMembers.userId, opts.targetUserId),
        eq(sessions.orgId, opts.orgId)
      )
    );

  for (const row of memberSessions) {
    // Cancel pending control requests from this user
    await db
      .update(controlRequests)
      .set({
        status: "cancelled",
        resolvedAt: new Date(),
        resolvedByUserId: opts.actor.id,
      })
      .where(
        and(
          eq(controlRequests.sessionId, row.sessionId),
          eq(controlRequests.requesterUserId, opts.targetUserId),
          eq(controlRequests.status, "pending")
        )
      );

    let sessionOwnerId = orgOwnerId;
    if (row.role === "owner") {
      // Transfer session ownership to org Owner
      const [existingOwnerRow] = await db
        .select()
        .from(sessionMembers)
        .where(
          and(
            eq(sessionMembers.sessionId, row.sessionId),
            eq(sessionMembers.userId, orgOwnerId)
          )
        )
        .limit(1);
      if (existingOwnerRow) {
        await db
          .update(sessionMembers)
          .set({ role: "owner", isExternal: false, isGuest: false })
          .where(
            and(
              eq(sessionMembers.sessionId, row.sessionId),
              eq(sessionMembers.userId, orgOwnerId)
            )
          );
      } else {
        await db.insert(sessionMembers).values({
          sessionId: row.sessionId,
          userId: orgOwnerId,
          role: "owner",
        });
      }
      await appendSessionEvent({
        sessionId: row.sessionId,
        eventType: "role_change",
        actorId: null,
        actorType: "human",
        payload: {
          actor: "system",
          reason: "ownership_transferred_on_removal",
          target_user_id: orgOwnerId,
          previous_owner_user_id: opts.targetUserId,
          new_role: "owner",
        },
      });
      sessionOwnerId = orgOwnerId;
    } else {
      const [ownerRow] = await db
        .select()
        .from(sessionMembers)
        .where(
          and(
            eq(sessionMembers.sessionId, row.sessionId),
            eq(sessionMembers.role, "owner")
          )
        )
        .limit(1);
      if (ownerRow) sessionOwnerId = ownerRow.userId;
    }

    if (row.controllerUserId === opts.targetUserId) {
      await db
        .update(sessions)
        .set({ controllerUserId: sessionOwnerId })
        .where(eq(sessions.id, row.sessionId));
      await appendSessionEvent({
        sessionId: row.sessionId,
        eventType: "control_revoked",
        actorId: null,
        actorType: "human",
        payload: {
          actor: "system",
          reason: "removed_from_org",
          target_user_id: opts.targetUserId,
          new_controller_user_id: sessionOwnerId,
        },
      });
      await appendSessionEvent({
        sessionId: row.sessionId,
        eventType: "control_granted",
        actorId: null,
        actorType: "human",
        payload: {
          actor: "system",
          via: "removed_from_org",
          new_controller_user_id: sessionOwnerId,
        },
      });
    }

    // Seat removal. The org-wide signal below runs only after this delete
    // and the membership delete have both committed.
    await db
      .delete(sessionMembers)
      .where(
        and(
          eq(sessionMembers.sessionId, row.sessionId),
          eq(sessionMembers.userId, opts.targetUserId)
        )
      );
    await deleteSessionReadMarker(row.sessionId, opts.targetUserId);
  }

  await db
    .delete(orgMemberships)
    .where(
      and(
        eq(orgMemberships.orgId, opts.orgId),
        eq(orgMemberships.userId, opts.targetUserId)
      )
    );

  const [targetUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, opts.targetUserId))
    .limit(1);
  if (targetUser?.activeOrgId === opts.orgId) {
    const personalId = await personalOrgIdFor(opts.targetUserId);
    await db
      .update(users)
      .set({ activeOrgId: personalId })
      .where(eq(users.id, opts.targetUserId));
  }

  await recordOrgAudit({
    orgId: opts.orgId,
    actorUserId: opts.actor.id,
    action: opts.reason,
    targetUserId: opts.targetUserId,
    payload: {
      org_name: org.name,
      driving_count: impact.drivingCount,
      owned_count: impact.ownedCount,
    },
  });

  // After the membership delete commits. Generation first, then the
  // targeted kick. Implicit viewers (no seat) only get the generation.
  await signalOrgSessions(opts.orgId);
  await Promise.all(
    memberSessions.map((row) =>
      publishAccessRevoked({
        sessionId: row.sessionId,
        targetUserId: opts.targetUserId,
        reason: "removed_from_org",
        orgName: org.name,
      })
    )
  );

  return { orgName: org.name, impact };
}

export async function transferOwnership(opts: {
  actor: AppUser;
  orgId: string;
  newOwnerUserId: string;
  confirmName: string;
}) {
  const { org, membership } = await requireOrgAccess(opts.actor, opts.orgId);
  if (isPersonalOrg(org)) {
    throw new AuthError("Cannot transfer a Personal workspace", 409);
  }
  if (membership.orgRole !== "owner") {
    throw new AuthError("Forbidden: only Owner can transfer ownership", 403);
  }
  if (opts.confirmName.trim() !== org.name) {
    throw new AuthError("Type the organization name to confirm", 400);
  }
  if (opts.newOwnerUserId === opts.actor.id) {
    throw new AuthError("Already the Owner", 400);
  }
  const target = await getOrgMembership(opts.orgId, opts.newOwnerUserId);
  if (!target) throw new AuthError("Member not found", 404);

  await db
    .update(orgMemberships)
    .set({ orgRole: "admin" })
    .where(
      and(
        eq(orgMemberships.orgId, opts.orgId),
        eq(orgMemberships.userId, opts.actor.id)
      )
    );
  await db
    .update(orgMemberships)
    .set({ orgRole: "owner" })
    .where(
      and(
        eq(orgMemberships.orgId, opts.orgId),
        eq(orgMemberships.userId, opts.newOwnerUserId)
      )
    );
  await db
    .update(orgs)
    .set({ createdBy: opts.newOwnerUserId })
    .where(eq(orgs.id, opts.orgId));

  await recordOrgAudit({
    orgId: opts.orgId,
    actorUserId: opts.actor.id,
    action: "ownership_transferred",
    targetUserId: opts.newOwnerUserId,
    payload: { previous_owner_user_id: opts.actor.id },
  });
  await signalOrgSessions(opts.orgId);

  return { org };
}

export async function createOrgInviteForSettings(opts: {
  actor: AppUser;
  orgId: string;
  email: string;
  expiresInHours?: number;
}) {
  const { org, membership } = await requireOrgAccess(opts.actor, opts.orgId);
  if (isPersonalOrg(org)) {
    throw new AuthError("Cannot invite into a Personal workspace", 409, {
      code: "PERSONAL_ORG_NO_INVITES",
    });
  }
  if (membership.orgRole !== "owner" && membership.orgRole !== "admin") {
    throw new AuthError("Forbidden: only Owner or Admin can invite", 403);
  }
  const result = await createOrgInvite({
    orgId: opts.orgId,
    createdBy: opts.actor.id,
    email: opts.email,
    expiresInHours: opts.expiresInHours,
  });
  await recordOrgAudit({
    orgId: opts.orgId,
    actorUserId: opts.actor.id,
    action: "member_invited",
    payload: { email: result.invite.email },
  });
  return result;
}

export async function listOrgInvitesForSettings(opts: {
  actor: AppUser;
  orgId: string;
}) {
  const { org, membership } = await requireOrgAccess(opts.actor, opts.orgId);
  if (isPersonalOrg(org)) {
    throw new AuthError("Personal workspace has no invites", 409);
  }
  if (membership.orgRole !== "owner" && membership.orgRole !== "admin") {
    throw new AuthError("Forbidden", 403);
  }
  return listOrgInvites(opts.orgId);
}

export async function revokeOrgInvite(opts: {
  actor: AppUser;
  orgId: string;
  inviteId: string;
}) {
  const { org, membership } = await requireOrgAccess(opts.actor, opts.orgId);
  if (isPersonalOrg(org)) {
    throw new AuthError("Personal workspace has no invites", 409);
  }
  if (membership.orgRole !== "owner" && membership.orgRole !== "admin") {
    throw new AuthError("Forbidden", 403);
  }
  const [invite] = await db
    .select()
    .from(orgInvites)
    .where(
      and(eq(orgInvites.id, opts.inviteId), eq(orgInvites.orgId, opts.orgId))
    )
    .limit(1);
  if (!invite) throw new AuthError("Invite not found", 404);
  if (invite.acceptedUserId) {
    throw new AuthError("Invite already accepted", 409);
  }
  await db.delete(orgInvites).where(eq(orgInvites.id, invite.id));
  await recordOrgAudit({
    orgId: opts.orgId,
    actorUserId: opts.actor.id,
    action: "invite_revoked",
    payload: { email: invite.email },
  });
  return { ok: true };
}
