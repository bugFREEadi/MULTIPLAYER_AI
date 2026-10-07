import "server-only";

/**
 * Invite to a Team organization — for real teammates / employees.
 * Accept inserts org_memberships (member) and switches active_org_id.
 * Never overwrites Personal workspace. Never use for freelancers
 * (use collaborator-invites instead). Guests never become org members.
 */

import { randomBytes } from "crypto";
import { and, desc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { orgInvites, orgs, users } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import type { AppUser } from "@/lib/auth";
import {
  addTeamMembershipAndSwitch,
  ensurePersonalWorkspace,
  isPersonalOrg,
} from "@/lib/org/workspace";

export type OrgInviteRow = typeof orgInvites.$inferSelect;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function createOrgInvite(opts: {
  orgId: string;
  createdBy: string;
  email: string;
  expiresInHours?: number;
}): Promise<{ invite: OrgInviteRow; token: string; inviteUrlPath: string }> {
  const email = normalizeEmail(opts.email);
  if (!email || !email.includes("@")) {
    throw new AuthError("Valid email is required", 400);
  }

  const [org] = await db
    .select()
    .from(orgs)
    .where(eq(orgs.id, opts.orgId))
    .limit(1);
  if (!org) {
    throw new AuthError("Organization not found", 404);
  }
  if (isPersonalOrg(org)) {
    throw new AuthError(
      "Cannot invite into a Personal workspace",
      409,
      { code: "PERSONAL_ORG_NO_INVITES" }
    );
  }

  const hours = opts.expiresInHours ?? 72 * 3;
  if (hours < 1 || hours > 24 * 30) {
    throw new AuthError("expires_in_hours must be between 1 and 720", 400);
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

  const [invite] = await db
    .insert(orgInvites)
    .values({
      orgId: opts.orgId,
      token,
      email,
      expiresAt,
      createdBy: opts.createdBy,
    })
    .returning();

  return {
    invite,
    token,
    inviteUrlPath: `/invite/org/${token}`,
  };
}

export async function getOrgInviteByToken(token: string) {
  const [invite] = await db
    .select()
    .from(orgInvites)
    .where(eq(orgInvites.token, token))
    .limit(1);
  return invite ?? null;
}

export async function getOrgInvitePreview(token: string) {
  const invite = await getOrgInviteByToken(token);
  if (!invite) return null;
  const [org] = await db
    .select()
    .from(orgs)
    .where(eq(orgs.id, invite.orgId))
    .limit(1);
  return {
    email: invite.email,
    orgName: org?.name ?? "Organization",
    orgId: invite.orgId,
    expiresAt: invite.expiresAt,
    expired: invite.expiresAt.getTime() <= Date.now(),
    accepted: Boolean(invite.acceptedUserId),
  };
}

/**
 * Newest unaccepted invite for email that has already expired (Path B flash).
 */
export async function findRecentExpiredOrgInviteByEmail(
  email: string | null | undefined
): Promise<{ invite: OrgInviteRow; orgName: string } | null> {
  const normalized = normalizeEmail(email ?? "");
  if (!normalized || !normalized.includes("@")) {
    return null;
  }

  const [invite] = await db
    .select()
    .from(orgInvites)
    .where(
      and(
        eq(orgInvites.email, normalized),
        isNull(orgInvites.acceptedUserId),
        lte(orgInvites.expiresAt, new Date())
      )
    )
    .orderBy(desc(orgInvites.expiresAt))
    .limit(1);

  if (!invite) return null;

  const [org] = await db
    .select()
    .from(orgs)
    .where(eq(orgs.id, invite.orgId))
    .limit(1);

  return {
    invite,
    orgName: org?.name ?? "that organization",
  };
}

/**
 * Newest pending, non-expired org invite for this email (Path A).
 */
export async function findPendingOrgInviteByEmail(
  email: string | null | undefined
): Promise<OrgInviteRow | null> {
  const normalized = normalizeEmail(email ?? "");
  if (!normalized || !normalized.includes("@")) {
    return null;
  }

  const [invite] = await db
    .select()
    .from(orgInvites)
    .where(
      and(
        eq(orgInvites.email, normalized),
        isNull(orgInvites.acceptedUserId),
        gt(orgInvites.expiresAt, new Date())
      )
    )
    .orderBy(desc(orgInvites.createdAt))
    .limit(1);

  return invite ?? null;
}

async function refreshUser(userId: string): Promise<AppUser> {
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) throw new AuthError("User not found", 500);
  return row;
}

/**
 * Path A: join Team org by matching email — adds membership, keeps/creates Personal.
 */
export async function acceptPendingOrgInviteByEmail(opts: {
  user: AppUser;
}): Promise<{ orgId: string; orgName: string; user: AppUser } | null> {
  const invite = await findPendingOrgInviteByEmail(opts.user.email);
  if (!invite) {
    return null;
  }

  const userEmail = normalizeEmail(opts.user.email ?? "");
  if (!userEmail || userEmail !== invite.email) {
    return null;
  }

  const [org] = await db
    .select()
    .from(orgs)
    .where(eq(orgs.id, invite.orgId))
    .limit(1);
  if (!org) {
    throw new AuthError("Organization not found", 404);
  }
  if (isPersonalOrg(org)) {
    return null;
  }

  // Ensure Personal first so invariants hold
  let user = await ensurePersonalWorkspace(opts.user);

  await addTeamMembershipAndSwitch({
    userId: user.id,
    orgId: invite.orgId,
    completeOnboarding: true,
  });
  user = await refreshUser(user.id);

  if (!invite.acceptedUserId) {
    await db
      .update(orgInvites)
      .set({
        acceptedUserId: user.id,
        acceptedAt: new Date(),
      })
      .where(eq(orgInvites.id, invite.id));
  }

  return { orgId: org.id, orgName: org.name, user };
}

/**
 * Accept: insert org_memberships (member), switch active_org_id to the Team.
 * Does not overwrite Personal. Soft success if already a member.
 */
export async function acceptOrgInvite(opts: {
  token: string;
  user: AppUser;
}): Promise<{
  orgId: string;
  orgName: string;
  alreadyAccepted?: boolean;
}> {
  const invite = await getOrgInviteByToken(opts.token);
  if (!invite) {
    throw new AuthError("Invalid organization invite", 404, {
      code: "INVITE_NOT_FOUND",
    });
  }

  const [org] = await db
    .select()
    .from(orgs)
    .where(eq(orgs.id, invite.orgId))
    .limit(1);
  if (!org) {
    throw new AuthError("Organization not found", 404);
  }
  if (isPersonalOrg(org)) {
    throw new AuthError(
      "Cannot invite into a Personal workspace",
      409,
      { code: "PERSONAL_ORG_NO_INVITES" }
    );
  }

  // Soft success: this user already accepted (even if expired).
  if (invite.acceptedUserId && invite.acceptedUserId === opts.user.id) {
    await ensurePersonalWorkspace(opts.user);
    await addTeamMembershipAndSwitch({
      userId: opts.user.id,
      orgId: invite.orgId,
      completeOnboarding: true,
    });
    return { orgId: org.id, orgName: org.name, alreadyAccepted: true };
  }

  if (invite.acceptedUserId && invite.acceptedUserId !== opts.user.id) {
    throw new AuthError(
      "This invite was already accepted by another user",
      409,
      {
        code: "INVITE_ALREADY_ACCEPTED",
        details: { orgName: org.name },
      }
    );
  }

  if (invite.expiresAt.getTime() <= Date.now()) {
    throw new AuthError("This invite has expired", 410, {
      code: "INVITE_EXPIRED",
      details: { orgName: org.name, inviteEmail: invite.email },
    });
  }

  const userEmail = (opts.user.email ?? "").trim().toLowerCase();
  if (!userEmail || userEmail !== invite.email) {
    throw new AuthError(
      `This invite is for ${invite.email}. You’re signed in as ${
        userEmail || "unknown"
      }.`,
      403,
      {
        code: "WRONG_EMAIL",
        details: {
          inviteEmail: invite.email,
          signedInEmail: userEmail || null,
          orgName: org.name,
        },
      }
    );
  }

  await ensurePersonalWorkspace(opts.user);
  const { alreadyMember } = await addTeamMembershipAndSwitch({
    userId: opts.user.id,
    orgId: invite.orgId,
    completeOnboarding: true,
  });

  if (!alreadyMember) {
    const { recordOrgAudit } = await import("@/lib/org/org-admin");
    await recordOrgAudit({
      orgId: invite.orgId,
      actorUserId: opts.user.id,
      action: "member_joined",
      targetUserId: opts.user.id,
    });
  }

  if (!invite.acceptedUserId) {
    await db
      .update(orgInvites)
      .set({
        acceptedUserId: opts.user.id,
        acceptedAt: new Date(),
      })
      .where(eq(orgInvites.id, invite.id));
  }

  return {
    orgId: org.id,
    orgName: org.name,
    alreadyAccepted: alreadyMember,
  };
}

export async function listOrgInvites(orgId: string) {
  return db.select().from(orgInvites).where(eq(orgInvites.orgId, orgId));
}

export async function findUserByEmailAnywhere(email: string) {
  const normalized = normalizeEmail(email);
  const [row] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1);
  return row ?? null;
}
