import "server-only";

import {
  ensureAppUserRow,
  ensurePersonalOrg,
  type AppUser,
} from "@/lib/auth";
import {
  acceptPendingOrgInviteByEmail,
  findRecentExpiredOrgInviteByEmail,
} from "@/lib/org-invites";

export type PostAuthPath = "path_a" | "path_b" | "returning";

export type PostAuthDestination = {
  path: PostAuthPath;
  href: "/sessions" | "/onboarding";
  user: AppUser;
  /** Set when Path A just joined (or was already joined). */
  joinedOrgName?: string;
  /** Path B first provision found an expired invite for this email. */
  expiredInviteFlash?: { orgName: string };
};

/**
 * Single post-Clerk gate: Path A (invite), Path B (onboarding), or returning.
 *
 * Path A prefers joining by pending email invite WITHOUT creating a personal org.
 * Path B creates a personal org and sends the user to /onboarding.
 */
export async function resolvePostAuthDestination(): Promise<PostAuthDestination> {
  let user = await ensureAppUserRow();

  if (user.orgId && user.onboardingCompletedAt) {
    return { path: "returning", href: "/sessions", user };
  }

  if (user.orgId && !user.onboardingCompletedAt) {
    return { path: "path_b", href: "/onboarding", user };
  }

  // No org yet — try Path A before creating a personal org.
  const joined = await acceptPendingOrgInviteByEmail({ user });
  if (joined) {
    return {
      path: "path_a",
      href: "/sessions",
      user: joined.user,
      joinedOrgName: joined.orgName,
    };
  }

  const expired = await findRecentExpiredOrgInviteByEmail(user.email);
  user = await ensurePersonalOrg(user);
  return {
    path: "path_b",
    href: "/onboarding",
    user,
    expiredInviteFlash: expired
      ? { orgName: expired.orgName }
      : undefined,
  };
}
