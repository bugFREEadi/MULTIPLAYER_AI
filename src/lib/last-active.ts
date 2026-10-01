import "server-only";

import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

const TOUCH_MS = 60_000;

/**
 * Latest activity for a user inside one workspace.
 * Greatest of users.last_seen_at, their latest event in this team's sessions,
 * and session_members.last_active_at in this team's sessions.
 */
export async function getLastActive(
  userId: string,
  orgId: string
): Promise<Date | null> {
  const result = await db.execute(sql`
    SELECT GREATEST(
      (SELECT last_seen_at FROM users WHERE id = ${userId}),
      (
        SELECT MAX(sm.last_active_at)
        FROM session_members sm
        JOIN sessions s ON s.id = sm.session_id
        WHERE sm.user_id = ${userId} AND s.org_id = ${orgId}
      ),
      (
        SELECT MAX(e.created_at)
        FROM session_events e
        JOIN sessions s ON s.id = e.session_id
        WHERE e.actor_id = ${userId} AND s.org_id = ${orgId}
      )
    ) AS last_active
  `);
  const rows = (
    Array.isArray(result) ? result : (result as { rows: unknown[] }).rows
  ) as Array<{ last_active: string | Date | null }>;
  const raw = rows[0]?.last_active;
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Throttled presence bump on every authenticated request. One PK update. */
export async function touchUserLastSeen(userId: string): Promise<void> {
  const cutoff = new Date(Date.now() - TOUCH_MS);
  await db
    .update(users)
    .set({ lastSeenAt: new Date() })
    .where(
      and(
        eq(users.id, userId),
        or(isNull(users.lastSeenAt), lt(users.lastSeenAt, cutoff))
      )
    );
}
