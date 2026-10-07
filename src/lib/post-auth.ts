import "server-only";

import {
  ensureAppUserRow,
  ensurePersonalOrg,
  type AppUser,
} from "@/lib/auth";
import {
  acceptPendingOrgInviteByEmail,
  findRecentExpiredOrgInviteByEmail,
} from "@/lib/org/org-invites";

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
 * Path A joins a Team organization (membership) and still ensures a Personal workspace.
 * Path B ensures Personal workspace and sends the user to /onboarding.
 */
export async function resolvePostAuthDestination(): Promise<PostAuthDestination> {
  let user = await ensureAppUserRow();

  if (user.activeOrgId && user.onboardingCompletedAt) {
    return { path: "returning", href: "/sessions", user };
  }

  if (user.activeOrgId && !user.onboardingCompletedAt) {
    return { path: "path_b", href: "/onboarding", user };
  }

  // No active workspace yet — try Path A before creating Personal.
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
