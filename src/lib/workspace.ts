/**
 * Workspace helpers — Personal workspace + Team organizations.
 *
 * Layers (use these exact words in UI/comments):
 * - Workspace: Personal | Team organization
 * - Org role: Owner · Admin · Member
 * - Session role: unchanged (Owner · Pilot · …)
 * - Guest: never an org member
 */
import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orgMemberships, orgs, sessions, users } from "@/db/schema";
import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";

export type OrgKind = "personal" | "team";
export type OrgRole = "owner" | "admin" | "member";

export type OrgRow = typeof orgs.$inferSelect;
export type OrgMembershipRow = typeof orgMemberships.$inferSelect;

export type ActiveWorkspace = {
  org: OrgRow;
  membership: OrgMembershipRow;
};

export function isPersonalOrg(org: Pick<OrgRow, "kind">) {
  return org.kind === "personal";
}

export function isTeamOrg(org: Pick<OrgRow, "kind">) {
  return org.kind === "team";
}

export async function getOrgMembership(
  orgId: string,
  userId: string
): Promise<OrgMembershipRow | null> {
  const [row] = await db
    .select()
    .from(orgMemberships)
    .where(
      and(eq(orgMemberships.orgId, orgId), eq(orgMemberships.userId, userId))
    )
    .limit(1);
  return row ?? null;
}

export async function userIsOrgMember(orgId: string, userId: string) {
  return Boolean(await getOrgMembership(orgId, userId));
}

async function getPersonalWorkspace(
  userId: string
): Promise<ActiveWorkspace | null> {
  const [row] = await db
    .select({
      org: orgs,
      membership: orgMemberships,
    })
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
  if (!row) return null;
  return { org: row.org, membership: row.membership };
}

/**
 * Resolve the workspace the user is currently viewing.
 * Reads users.active_org_id, verifies membership, falls back to Personal
 * (and repairs active_org_id) if the membership is gone.
 */
export async function getActiveWorkspace(
  actor: AppUser
): Promise<ActiveWorkspace> {
  if (actor.activeOrgId) {
    const [row] = await db
      .select({
        org: orgs,
        membership: orgMemberships,
      })
      .from(orgMemberships)
      .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
      .where(
        and(
          eq(orgMemberships.orgId, actor.activeOrgId),
          eq(orgMemberships.userId, actor.id)
        )
      )
      .limit(1);
    if (row) {
      return { org: row.org, membership: row.membership };
    }
  }

  const personal = await getPersonalWorkspace(actor.id);
  if (!personal) {
    throw new AuthError(
      "No Personal workspace found — contact support",
      500
    );
  }

  if (actor.activeOrgId !== personal.org.id) {
    await db
      .update(users)
      .set({ activeOrgId: personal.org.id })
      .where(eq(users.id, actor.id));
  }

  return personal;
}

/** Org id for scoping list/create/analytics — active workspace. */
export async function requireActiveOrgId(actor: AppUser): Promise<string> {
  const { org } = await getActiveWorkspace(actor);
  return org.id;
}

export async function setActiveWorkspace(
  userId: string,
  orgId: string
): Promise<ActiveWorkspace> {
  const membership = await getOrgMembership(orgId, userId);
  if (!membership) {
    throw new AuthError("Not a member of that workspace", 403);
  }
  const [org] = await db.select().from(orgs).where(eq(orgs.id, orgId)).limit(1);
  if (!org) {
    throw new AuthError("Workspace not found", 404);
  }
  await db
    .update(users)
    .set({ activeOrgId: orgId })
    .where(eq(users.id, userId));
  return { org, membership };
}

/**
 * If the user is an org member of the session's workspace and it isn't active,
 * switch active_org_id so deep links work. No-op for guests/external.
 */
export async function maybeAutoSwitchWorkspaceForSession(opts: {
  user: AppUser;
  sessionOrgId: string | null;
  isGuest?: boolean;
  isExternal?: boolean;
}): Promise<{ switched: boolean; orgId: string | null }> {
  if (opts.isGuest || opts.isExternal || !opts.sessionOrgId) {
    return { switched: false, orgId: opts.user.activeOrgId };
  }
  if (opts.user.activeOrgId === opts.sessionOrgId) {
    return { switched: false, orgId: opts.sessionOrgId };
  }
  const membership = await getOrgMembership(
    opts.sessionOrgId,
    opts.user.id
  );
  if (!membership) {
    return { switched: false, orgId: opts.user.activeOrgId };
  }
  await db
    .update(users)
    .set({ activeOrgId: opts.sessionOrgId })
    .where(eq(users.id, opts.user.id));
  return { switched: true, orgId: opts.sessionOrgId };
}

export type WorkspaceListItem = {
  orgId: string;
  name: string;
  kind: OrgKind;
  orgRole: OrgRole;
  memberCount: number;
  isActive: boolean;
};

export async function listUserWorkspaces(
  userId: string,
  activeOrgId: string | null
): Promise<WorkspaceListItem[]> {
  const rows = await db
    .select({
      orgId: orgs.id,
      name: orgs.name,
      kind: orgs.kind,
      orgRole: orgMemberships.orgRole,
    })
    .from(orgMemberships)
    .innerJoin(orgs, eq(orgs.id, orgMemberships.orgId))
    .where(eq(orgMemberships.userId, userId))
    .orderBy(asc(orgs.name));

  const counts = await db
    .select({
      orgId: orgMemberships.orgId,
      n: sql<number>`count(*)::int`,
    })
    .from(orgMemberships)
    .groupBy(orgMemberships.orgId);
  const countByOrg = new Map(counts.map((c) => [c.orgId, Number(c.n)]));

  const items: WorkspaceListItem[] = rows.map((r) => ({
    orgId: r.orgId,
    name: r.name,
    kind: (r.kind === "team" ? "team" : "personal") as OrgKind,
    orgRole: (r.orgRole as OrgRole) || "member",
    memberCount: countByOrg.get(r.orgId) ?? 1,
    isActive: r.orgId === activeOrgId,
  }));

  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "personal" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return items;
}

/**
 * Create a Team organization; caller becomes Owner; switches active workspace.
 */
export async function createTeamOrganization(opts: {
  user: AppUser;
  name: string;
}): Promise<ActiveWorkspace> {
  const name = opts.name.trim();
  if (!name || name.length > 120) {
    throw new AuthError("Organization name must be 1–120 characters", 400);
  }

  const [org] = await db
    .insert(orgs)
    .values({
      name,
      kind: "team",
      createdBy: opts.user.id,
    })
    .returning();

  const [membership] = await db
    .insert(orgMemberships)
    .values({
      orgId: org.id,
      userId: opts.user.id,
      orgRole: "owner",
    })
    .returning();

  await db
    .update(users)
    .set({ activeOrgId: org.id })
    .where(eq(users.id, opts.user.id));

  return { org, membership };
}

/**
 * Ensure Personal workspace exists (signup Path B).
 * Creates kind=personal org, owner membership, sets active_org_id.
 * Does not write users.org_id (deprecated).
 * Guests (clerkId guest:…) never get a Personal workspace.
 */
export async function ensurePersonalWorkspace(
  user: AppUser
): Promise<AppUser> {
  if (user.clerkId.startsWith("guest:")) {
    return user;
  }

  const existing = await getPersonalWorkspace(user.id);
  if (existing) {
    if (!user.activeOrgId) {
      const [updated] = await db
        .update(users)
        .set({
          activeOrgId: existing.org.id,
          onboardingStep: user.onboardingStep ?? "workspace",
        })
        .where(eq(users.id, user.id))
        .returning();
      return updated;
    }
    return user;
  }

  const [org] = await db
    .insert(orgs)
    .values({
      name: `${user.name ?? user.email ?? "Personal"}'s workspace`,
      kind: "personal",
      createdBy: user.id,
    })
    .returning();

  await db.insert(orgMemberships).values({
    orgId: org.id,
    userId: user.id,
    orgRole: "owner",
  });

  const [updated] = await db
    .update(users)
    .set({
      activeOrgId: org.id,
      onboardingStep: user.onboardingStep ?? "workspace",
    })
    .where(eq(users.id, user.id))
    .returning();

  return updated;
}

/**
 * Add membership (member) to a Team organization; switch active to it.
 * Rejects personal orgs. Idempotent if already a member.
 */
export async function addTeamMembershipAndSwitch(opts: {
  userId: string;
  orgId: string;
  orgRole?: OrgRole;
  completeOnboarding?: boolean;
}): Promise<{ org: OrgRow; membership: OrgMembershipRow; alreadyMember: boolean }> {
  const [org] = await db
    .select()
    .from(orgs)
    .where(eq(orgs.id, opts.orgId))
    .limit(1);
  if (!org) {
    throw new AuthError("Organization not found", 404);
  }
  if (org.kind === "personal") {
    throw new AuthError(
      "Cannot invite into a Personal workspace",
      409,
      { code: "PERSONAL_ORG_NO_INVITES" }
    );
  }

  const existing = await getOrgMembership(opts.orgId, opts.userId);
  if (existing) {
    await db
      .update(users)
      .set({
        activeOrgId: opts.orgId,
        ...(opts.completeOnboarding
          ? {
              onboardingCompletedAt: new Date(),
              onboardingStep: "done",
            }
          : {}),
      })
      .where(eq(users.id, opts.userId));
    return { org, membership: existing, alreadyMember: true };
  }

  const [membership] = await db
    .insert(orgMemberships)
    .values({
      orgId: opts.orgId,
      userId: opts.userId,
      orgRole: opts.orgRole ?? "member",
    })
    .returning();

  await db
    .update(users)
    .set({
      activeOrgId: opts.orgId,
      ...(opts.completeOnboarding
        ? {
            onboardingCompletedAt: new Date(),
            onboardingStep: "done",
          }
        : {}),
    })
    .where(eq(users.id, opts.userId));

  return { org, membership, alreadyMember: false };
}

/** List users who are members of an org (for add-member-to-session search). */
export async function listOrgMemberUsers(orgId: string) {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      orgRole: orgMemberships.orgRole,
    })
    .from(orgMemberships)
    .innerJoin(users, eq(users.id, orgMemberships.userId))
    .where(eq(orgMemberships.orgId, orgId));
}

export async function findOrgMemberByEmail(orgId: string, email: string) {
  const normalized = email.trim().toLowerCase();
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      orgRole: orgMemberships.orgRole,
    })
    .from(orgMemberships)
    .innerJoin(users, eq(users.id, orgMemberships.userId))
    .where(
      and(
        eq(orgMemberships.orgId, orgId),
        sql`lower(${users.email}) = ${normalized}`
      )
    )
    .limit(1);
  return row ?? null;
}

/** Session belongs to org — used when checking deep-link access. */
export async function getSessionOrgId(sessionId: string) {
  const [row] = await db
    .select({ orgId: sessions.orgId })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row?.orgId ?? null;
}
