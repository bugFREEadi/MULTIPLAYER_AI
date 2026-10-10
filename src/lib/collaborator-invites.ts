import "server-only";

/**
 * Three invite paths (do not conflate):
 *
 * 1. Add team member (POST /api/sessions/:id/members) — same-org Clerk users only.
 * 2. External collaborator (this module) — Clerk account, session_members.is_external,
 *    never moves users.org_id; session list is membership-only for them.
 * 3. Guest magic-link (guest-auth) — no Clerk, cookie-scoped, temporary.
 *
 * Org invite (org-invites.ts) is separate: joins the organization for employees.
 */

import { createHash, randomBytes } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  sessionCollaboratorInvites,
  sessionMembers,
  sessions,
  users,
} from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import type { AppUser } from "@/lib/auth";
import { isSessionRole, type SessionRole } from "@/lib/rbac";
import { setSessionVisibility } from "@/lib/guest-auth";
import { userIsOrgMember } from "@/lib/org/workspace";

export type CollaboratorInviteRow =
  typeof sessionCollaboratorInvites.$inferSelect;

/** Roles allowed for external freelancers — not owner (org-adjacent). */
export const EXTERNAL_COLLABORATOR_ROLES = [
  "pilot",
  "co_pilot",
  "reviewer",
  "observer",
] as const;

export type ExternalCollaboratorRole =
  (typeof EXTERNAL_COLLABORATOR_ROLES)[number];

export function isExternalCollaboratorRole(
  value: string
): value is ExternalCollaboratorRole {
  return (EXTERNAL_COLLABORATOR_ROLES as readonly string[]).includes(value);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function createCollaboratorInvite(opts: {
  sessionId: string;
  orgId: string;
  createdBy: string;
  email: string;
  role: ExternalCollaboratorRole;
  externalOrgName?: string | null;
  expiresInHours?: number;
}): Promise<{
  invite: CollaboratorInviteRow;
  token: string;
  inviteUrlPath: string;
}> {
  const email = normalizeEmail(opts.email);
  if (!email || !email.includes("@")) {
    throw new AuthError("Valid email is required", 400);
  }
  if (!isExternalCollaboratorRole(opts.role)) {
    throw new AuthError("Invalid collaborator role", 400);
  }

  const hours = opts.expiresInHours ?? 72 * 2;
  if (hours < 1 || hours > 24 * 30) {
    throw new AuthError("expires_in_hours must be between 1 and 720", 400);
  }

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, opts.sessionId))
    .limit(1);
  if (!session || session.orgId !== opts.orgId) {
    throw new AuthError("Session not found", 404);
  }

  // External collaborators only on client_facing sessions (segmentation).
  if (session.visibility !== "client_facing") {
    await setSessionVisibility({
      sessionId: opts.sessionId,
      orgId: opts.orgId,
      visibility: "client_facing",
    });
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

  const [invite] = await db
    .insert(sessionCollaboratorInvites)
    .values({
      sessionId: opts.sessionId,
      token,
      email,
      role: opts.role,
      externalOrgName: opts.externalOrgName?.trim() || null,
      expiresAt,
      createdBy: opts.createdBy,
    })
    .returning();

  return {
    invite,
    token,
    inviteUrlPath: `/invite/collaborator/${token}`,
  };
}

export async function getCollaboratorInviteByToken(token: string) {
  const [invite] = await db
    .select()
    .from(sessionCollaboratorInvites)
    .where(eq(sessionCollaboratorInvites.token, token))
    .limit(1);
  return invite ?? null;
}

/**
 * Accept: add session membership with is_external=true.
 * NEVER changes users.org_id.
 */
export async function acceptCollaboratorInvite(opts: {
  token: string;
  user: AppUser;
}): Promise<{ sessionId: string; role: string }> {
  const invite = await getCollaboratorInviteByToken(opts.token);
  if (!invite) {
    throw new AuthError("Invalid collaborator invite", 404);
  }
  if (invite.expiresAt.getTime() <= Date.now()) {
    throw new AuthError("Collaborator invite has expired", 401);
  }
  if (invite.acceptedUserId && invite.acceptedUserId !== opts.user.id) {
    throw new AuthError("This invite was already accepted by another user", 409);
  }

  const userEmail = (opts.user.email ?? "").trim().toLowerCase();
  if (!userEmail || userEmail !== invite.email) {
    throw new AuthError(
      `Sign in with ${invite.email} to accept this invite (signed in as ${
        userEmail || "unknown"
      })`,
      403
    );
  }

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, invite.sessionId))
    .limit(1);
  if (!session) {
    throw new AuthError("Session not found", 404);
  }
  if (session.visibility === "internal_only") {
    throw new AuthError(
      "This session is internal_only — external collaborators cannot join",
      403
    );
  }

  // Same-org users should use Add team member, not this path — but allow accept
  // if they were invited this way; still mark is_external only when not an org member.
  const isExternal = session.orgId
    ? !(await userIsOrgMember(session.orgId, opts.user.id))
    : true;

  const [existing] = await db
    .select()
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, invite.sessionId),
        eq(sessionMembers.userId, opts.user.id)
      )
    )
    .limit(1);

  if (existing) {
    await db
      .update(sessionMembers)
      .set({
        role: invite.role,
        isExternal: isExternal || Boolean(existing.isExternal),
        guestOrgName: invite.externalOrgName,
        isGuest: false,
      })
      .where(
        and(
          eq(sessionMembers.sessionId, invite.sessionId),
          eq(sessionMembers.userId, opts.user.id)
        )
      );
  } else {
    await db.insert(sessionMembers).values({
      sessionId: invite.sessionId,
      userId: opts.user.id,
      role: invite.role,
      isExternal: true,
      isGuest: false,
      guestOrgName: invite.externalOrgName,
    });
  }

  // Force is_external=true for cross-org (freelancer path). Same-org accidental
  // invite still gets membership without org move.
  if (isExternal) {
    await db
      .update(sessionMembers)
      .set({ isExternal: true })
      .where(
        and(
          eq(sessionMembers.sessionId, invite.sessionId),
          eq(sessionMembers.userId, opts.user.id)
        )
      );
  }

  if (!invite.acceptedUserId) {
    await db
      .update(sessionCollaboratorInvites)
      .set({
        acceptedUserId: opts.user.id,
        acceptedAt: new Date(),
      })
      .where(eq(sessionCollaboratorInvites.id, invite.id));
  }

  return { sessionId: invite.sessionId, role: invite.role };
}

export async function listCollaboratorInvitesForSession(sessionId: string) {
  return db
    .select()
    .from(sessionCollaboratorInvites)
    .where(eq(sessionCollaboratorInvites.sessionId, sessionId));
}

/** Preview for accept page (no auth). */
export async function getCollaboratorInvitePreview(token: string) {
  const invite = await getCollaboratorInviteByToken(token);
  if (!invite) return null;
  const [session] = await db
    .select({
      id: sessions.id,
      title: sessions.title,
      visibility: sessions.visibility,
    })
    .from(sessions)
    .where(eq(sessions.id, invite.sessionId))
    .limit(1);
  return {
    email: invite.email,
    role: invite.role,
    externalOrgName: invite.externalOrgName,
    expiresAt: invite.expiresAt,
    expired: invite.expiresAt.getTime() <= Date.now(),
    accepted: Boolean(invite.acceptedUserId),
    sessionTitle: session?.title ?? null,
    sessionId: invite.sessionId,
    visibility: session?.visibility ?? null,
  };
}

export function fingerprintEmail(email: string): string {
  return createHash("sha256").update(normalizeEmail(email)).digest("hex").slice(0, 12);
}

export function assertValidSessionRole(role: string): asserts role is SessionRole {
  if (!isSessionRole(role)) {
    throw new AuthError("Invalid session role", 400);
  }
}

/** Find org user by email (case-insensitive) — used only for same-org add. */
export async function findOrgUserByEmail(orgId: string, email: string) {
  const { findOrgMemberByEmail } = await import("@/lib/org/workspace");
  const row = await findOrgMemberByEmail(orgId, email);
  if (!row) return null;
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, row.id))
    .limit(1);
  return user ?? null;
}
