import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { isGuestClerkId } from "@/lib/guest-auth";
import { getSessionAccess } from "@/lib/sessions/session-access";

/**
 * Explicit session members, including external collaborators.
 * Guests are rejected. A missing row is "no unread", not "everything is unread".
 */
async function requireMarkerSeat(
  user: AppUser,
  sessionId: string,
  guestSessionId?: string | null
) {
  const access = await getSessionAccess(user, sessionId, guestSessionId);
  if (!access.session || access.notFound || !access.canView) {
    throw new AuthError("Session not found", 404);
  }
  const guest =
    access.source === "guest" ||
    Boolean(access.explicit?.isGuest) ||
    isGuestClerkId(user.clerkId);
  if (guest || access.source !== "member" || !access.explicit) {
    throw new AuthError("Forbidden", 403);
  }
  return access;
}

function sqlRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: unknown }).rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

export async function deleteSessionReadMarker(sessionId: string, userId: string) {
  await db.execute(sql`
    delete from session_read_markers
    where session_id = ${sessionId}::uuid
      and user_id = ${userId}::uuid
  `);
}

export async function getLastReadSeq(
  sessionId: string,
  userId: string
): Promise<number | null> {
  const rows = await db.execute<{ last_read_seq: number }>(sql`
    select last_read_seq
    from session_read_markers
    where session_id = ${sessionId} and user_id = ${userId}
    limit 1
  `);
  const row = sqlRows<{ last_read_seq: number }>(rows)[0];
  return row ? Number(row.last_read_seq) : null;
}

async function maxSequence(sessionId: string): Promise<number> {
  const rows = await db.execute<{ n: number }>(sql`
    select coalesce(max(sequence_number), 0)::int as n
    from session_events
    where session_id = ${sessionId}
  `);
  return Number(sqlRows<{ n: number }>(rows)[0]?.n ?? 0);
}

async function writeMarker(sessionId: string, userId: string, lastReadSeq: number) {
  await db.execute(sql`
    insert into session_read_markers (session_id, user_id, last_read_seq, updated_at)
    values (${sessionId}, ${userId}, ${lastReadSeq}, now())
    on conflict (session_id, user_id)
    do update set last_read_seq = excluded.last_read_seq, updated_at = now()
  `);
}

/** Opening a session stores the current max sequence. */
export async function markSessionRead(opts: {
  user: AppUser;
  sessionId: string;
  guestSessionId?: string | null;
}) {
  await requireMarkerSeat(opts.user, opts.sessionId, opts.guestSessionId);
  const lastReadSeq = await maxSequence(opts.sessionId);
  await writeMarker(opts.sessionId, opts.user.id, lastReadSeq);
  return lastReadSeq;
}

/** Mark unread on message N stores N − 1. */
export async function markSessionUnread(opts: {
  user: AppUser;
  sessionId: string;
  sequenceNumber: number;
  guestSessionId?: string | null;
}) {
  await requireMarkerSeat(opts.user, opts.sessionId, opts.guestSessionId);
  if (!Number.isInteger(opts.sequenceNumber) || opts.sequenceNumber < 1) {
    throw new AuthError("sequenceNumber must be a positive integer", 400);
  }
  const found = await db.execute<{ sequence_number: number }>(sql`
    select sequence_number
    from session_events
    where session_id = ${opts.sessionId}
      and sequence_number = ${opts.sequenceNumber}
    limit 1
  `);
  if (!sqlRows(found)[0]) {
    throw new AuthError("Message not found", 404);
  }
  const lastReadSeq = opts.sequenceNumber - 1;
  await writeMarker(opts.sessionId, opts.user.id, lastReadSeq);
  return lastReadSeq;
}

/**
 * Events after the marker that this user did not create.
 * Sessions with no marker are absent from the map.
 */
export async function unreadCountsForUser(
  userId: string,
  sessionIds: string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (sessionIds.length === 0) return counts;
  const idList = sql.join(
    sessionIds.map((id) => sql`${id}`),
    sql`, `
  );
  const rows = await db.execute<{ session_id: string; n: number }>(sql`
    select m.session_id, count(*)::int as n
    from session_read_markers m
    join session_events e
      on e.session_id = m.session_id
     and e.sequence_number > m.last_read_seq
     and e.actor_id is distinct from ${userId}::uuid
    where m.user_id = ${userId}
      and m.session_id in (${idList})
    group by m.session_id
  `);
  for (const row of sqlRows<{ session_id: string; n: number }>(rows)) {
    counts.set(row.session_id, Number(row.n));
  }
  return counts;
}

export async function readOwnMarker(opts: {
  user: AppUser;
  sessionId: string;
  guestSessionId?: string | null;
}) {
  await requireMarkerSeat(opts.user, opts.sessionId, opts.guestSessionId);
  return getLastReadSeq(opts.sessionId, opts.user.id);
}
