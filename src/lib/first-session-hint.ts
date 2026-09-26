import "server-only";

import { and, count, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { sessionMembers, sessions, users } from "@/db/schema";
import type { AppUser } from "@/lib/auth";

/**
 * Show rule (Increment 3):
 * Hint appears only when ALL are true:
 * 1. Actor is not a guest (no guest cookie / isGuest membership)
 * 2. Membership is not external (freelancer collaborator)
 * 3. User's active workspace matches the session's org (same workspace)
 * 4. users.first_session_hint_dismissed_at is null
 * 5. User has exactly ONE non-guest membership in sessions belonging to
 *    their current org (their first org session)
 *
 * Creating a second org session → count ≥ 2 → hint never shows again
 * (even if not dismissed). Dismiss also hides permanently.
 */
export async function countUserOrgSessionMemberships(
  userId: string,
  orgId: string
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(sessionMembers)
    .innerJoin(sessions, eq(sessions.id, sessionMembers.sessionId))
    .where(
      and(
        eq(sessionMembers.userId, userId),
        eq(sessions.orgId, orgId),
        or(eq(sessionMembers.isGuest, false), isNull(sessionMembers.isGuest))
      )
    );
  return Number(row?.n ?? 0);
}

export async function shouldShowFirstSessionHint(opts: {
  user: AppUser;
  sessionOrgId: string | null;
  isGuestActor: boolean;
  isGuestMembership: boolean;
  isExternalMembership: boolean;
}): Promise<boolean> {
  if (opts.isGuestActor || opts.isGuestMembership || opts.isExternalMembership) {
    return false;
  }
  if (opts.user.firstSessionHintDismissedAt) {
    return false;
  }
  if (!opts.user.activeOrgId || !opts.sessionOrgId) {
    return false;
  }
  if (opts.user.activeOrgId !== opts.sessionOrgId) {
    return false;
  }

  const n = await countUserOrgSessionMemberships(
    opts.user.id,
    opts.user.activeOrgId
  );
  return n === 1;
}

export async function dismissFirstSessionHint(
  userId: string
): Promise<AppUser | null> {
  const [updated] = await db
    .update(users)
    .set({ firstSessionHintDismissedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  return updated ?? null;
}
