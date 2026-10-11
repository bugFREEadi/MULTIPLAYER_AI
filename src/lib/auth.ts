import "server-only";

import { auth, currentUser } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import { isGuestClerkId, resolveGuestUser } from "@/lib/guest-auth";
import { acceptPendingOrgInviteByEmail } from "@/lib/org/org-invites";
import { touchUserLastSeen } from "@/lib/last-active";
import { ensurePersonalWorkspace } from "@/lib/org/workspace";

export type AppUser = typeof users.$inferSelect;
export { AuthError };

export type ActorContext = {
  user: AppUser;
  /** Present when authenticated via guest magic-link cookie (not Clerk). */
  guestSessionId: string | null;
};

type AuthIdentity = {
  clerkId: string;
  name: string | null;
  email: string | null;
};

function hasRealClerkKeys() {
  return (
    Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    Boolean(process.env.CLERK_SECRET_KEY) &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.includes("placeholder") &&
    !process.env.CLERK_SECRET_KEY?.includes("placeholder")
  );
}

function claimString(claims: unknown, key: string): string | null {
  if (!claims || typeof claims !== "object") return null;
  const value = (claims as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function clerkHttpStatus(error: unknown): number | null {
  if (!error || typeof error !== "object" || !("status" in error)) return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" ? status : null;
}

function identityFromSessionClaims(
  clerkId: string,
  claims: unknown
): AuthIdentity {
  const email =
    claimString(claims, "email") ??
    claimString(claims, "primary_email_address");
  const joined = [claimString(claims, "first_name"), claimString(claims, "last_name")]
    .filter(Boolean)
    .join(" ");
  const name =
    claimString(claims, "name") ??
    (joined || claimString(claims, "username"));
  return { clerkId, name, email };
}

async function resolveIdentity(): Promise<AuthIdentity | null> {
  if (hasRealClerkKeys()) {
    // Reads Clerk session cookie and/or Authorization: Bearer <session JWT>.
    const session = await auth();
    if (session.userId) {
      try {
        const clerkUser = await currentUser();
        const email =
          clerkUser?.primaryEmailAddress?.emailAddress ??
          clerkUser?.emailAddresses[0]?.emailAddress ??
          null;
        const name =
          [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(" ") ||
          clerkUser?.username ||
          null;
        return { clerkId: session.userId, name, email };
      } catch (error) {
        const status = clerkHttpStatus(error);
        console.error(
          "[auth] currentUser failed",
          status ?? "no-status",
          error instanceof Error ? error.message : error
        );
        // Stale or deleted Clerk user. Do not invent an app row.
        if (status === 401 || status === 404) return null;
        // Clerk Backend API blip. The session cookie already identified the user.
        return identityFromSessionClaims(session.userId, session.sessionClaims);
      }
    }
  }

  if (process.env.ALLOW_DEV_AUTH !== "true") {
    return null;
  }

  const headerStore = await headers();
  const clerkId = headerStore.get("x-dev-clerk-id");
  if (!clerkId) {
    return null;
  }

  return {
    clerkId,
    name: headerStore.get("x-dev-user-name"),
    email: headerStore.get("x-dev-user-email"),
  };
}

/**
 * Ensure a users row exists for this Clerk identity — does NOT create an org.
 * Syncs name/email when Clerk profile changed.
 */
export async function ensureAppUserRow(): Promise<AppUser> {
  const identity = await resolveIdentity();
  if (!identity) {
    console.warn("[auth] ensureAppUserRow: no identity (Clerk session missing)");
    throw new AuthError("Unauthorized", 401);
  }
  if (isGuestClerkId(identity.clerkId)) {
    console.warn(
      "[auth] ensureAppUserRow: guest clerk id rejected",
      identity.clerkId.slice(0, 18)
    );
    throw new AuthError("Unauthorized", 401);
  }

  const existing = await db.query.users.findFirst({
    where: eq(users.clerkId, identity.clerkId),
  });

  if (existing) {
    if (
      (identity.name && identity.name !== existing.name) ||
      (identity.email && identity.email !== existing.email)
    ) {
      const [updated] = await db
        .update(users)
        .set({
          name: identity.name ?? existing.name,
          email: identity.email ?? existing.email,
        })
        .where(eq(users.id, existing.id))
        .returning();
      return updated;
    }
    return existing;
  }

  const [created] = await db
    .insert(users)
    .values({
      clerkId: identity.clerkId,
      orgId: null,
      name: identity.name,
      email: identity.email,
      onboardingCompletedAt: null,
      onboardingStep: null,
    })
    .returning();

  return created;
}

/**
 * Path B: ensure a Personal workspace (kind=personal, owner membership).
 * No-op if the user already owns a Personal workspace.
 * @deprecated name kept for callers — prefers activeOrgId + org_memberships.
 */
export async function ensurePersonalOrg(user: AppUser): Promise<AppUser> {
  return ensurePersonalWorkspace(user);
}

/**
 * Resolve Clerk (or dev) app user — never a guest.
 * Prefer {@link requireActor} for session APIs that guests may call.
 *
 * Provisioning order:
 * 1. Ensure users row (no workspace yet)
 * 2. Path A — accept pending org invite by email (adds Team membership; still gets Personal)
 * 3. Path B — ensure Personal workspace
 */
export async function requireAppUser(): Promise<AppUser> {
  let user = await ensureAppUserRow();

  // Path A: pending Team org invite by email
  const joined = await acceptPendingOrgInviteByEmail({ user });
  if (joined) {
    user = joined.user;
  }

  // Every user must have exactly one Personal workspace
  user = await ensurePersonalWorkspace(user);
  void touchUserLastSeen(user.id).catch(() => {});
  return user;
}

/**
 * Resolve the request actor for session APIs that guests may also call.
 *
 * Precedence (deliberate — do not invert):
 * 1. Clerk / team identity wins whenever present. A guest cookie must NEVER
 *    override or shadow a signed-in team member (create session, open other
 *    sessions, etc.).
 * 2. Only when there is no Clerk session do we accept the guest magic-link
 *    cookie — and only for its single bound session when `sessionId` is given.
 *
 * Org settings / create-session / team-only mutators must keep using
 * {@link requireAppUser} so guest cookies are ignored entirely.
 */
export async function requireActor(opts?: {
  /** When set, guest cookie must match this session or access is denied. */
  sessionId?: string;
}): Promise<ActorContext> {
  try {
    const user = await requireAppUser();
    return { user, guestSessionId: null };
  } catch (error) {
    if (!(error instanceof AuthError) || error.status !== 401) {
      throw error;
    }
  }

  const guest = await resolveGuestUser();
  if (guest.status === "expired") {
    throw new AuthError("This link has expired", 401, { code: "guest_expired" });
  }
  if (guest.status !== "active") {
    throw new AuthError("Unauthorized", 401);
  }

  if (opts?.sessionId && guest.sessionId !== opts.sessionId) {
    throw new AuthError(
      `Forbidden: guest access is limited to one invited session and cannot be used for this session`,
      403
    );
  }

  return { user: guest.user, guestSessionId: guest.sessionId };
}

export function jsonError(error: unknown) {
  if (error instanceof AuthError) {
    if (error.details?.cannotSend === true) {
      return Response.json(
        {
          error: "cannot_send",
          reason: error.code,
          message: error.message,
          meta: (error.details.meta as Record<string, unknown> | undefined) ?? {},
        },
        { status: error.status }
      );
    }
    return Response.json(
      {
        error: error.message,
        ...(error.code ? { code: error.code } : {}),
        ...(error.details ? { details: error.details } : {}),
        ...(typeof error.details?.reason === "string"
          ? { reason: error.details.reason }
          : {}),
        ...(typeof error.details?.orgName === "string"
          ? { orgName: error.details.orgName }
          : {}),
      },
      { status: error.status }
    );
  }
  console.error(error);
  const message = error instanceof Error ? error.message : "Internal server error";
  if (message.includes("ANTHROPIC_API_KEY") || message.includes("ANTHROPIC_AUTH_TOKEN")) {
    return Response.json({ error: message }, { status: 503 });
  }
  const statusCode =
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    typeof (error as { statusCode: unknown }).statusCode === "number"
      ? (error as { statusCode: number }).statusCode
      : undefined;
  if (statusCode === 401 || statusCode === 403) {
    return Response.json(
      {
        error:
          "Anthropic authentication failed. Set a valid ANTHROPIC_API_KEY in .env.local and restart the dev server.",
      },
      { status: 503 }
    );
  }
  if (statusCode && statusCode >= 400 && statusCode < 600) {
    return Response.json(
      { error: message || `Upstream model error (${statusCode})` },
      { status: 502 }
    );
  }
  return Response.json({ error: "Internal server error" }, { status: 500 });
}
