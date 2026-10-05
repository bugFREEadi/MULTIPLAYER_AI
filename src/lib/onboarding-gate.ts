import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/**
 * True when this Clerk user must still finish /onboarding.
 * A missing app row counts as incomplete so a direct /sessions hit
 * cannot skip provisioning.
 */
export async function clerkOnboardingIncomplete(
  clerkUserId: string
): Promise<boolean> {
  const [row] = await db
    .select({ completedAt: users.onboardingCompletedAt })
    .from(users)
    .where(eq(users.clerkId, clerkUserId))
    .limit(1);
  if (!row) return true;
  return row.completedAt == null;
}

/** Paths that must stay reachable while onboarding is unfinished. */
export function skipsOnboardingGate(pathname: string): boolean {
  return (
    pathname === "/onboarding" ||
    pathname.startsWith("/onboarding/") ||
    pathname === "/post-auth" ||
    pathname.startsWith("/post-auth/") ||
    // Onboarding itself calls these (invite link, first session, step save).
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/trpc" ||
    pathname.startsWith("/trpc/") ||
    pathname === "/sign-in" ||
    pathname.startsWith("/sign-in/") ||
    pathname === "/sign-up" ||
    pathname.startsWith("/sign-up/")
  );
}
