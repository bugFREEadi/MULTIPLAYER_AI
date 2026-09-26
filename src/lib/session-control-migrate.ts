/**
 * One-shot backfill + repair for take-control v2.
 * Run after drizzle migration 0014_session_control_v2.
 */
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessionEvents, sessionMembers, sessions } from "@/db/schema";

export type RoleRepairSkip = {
  sessionId: string;
  userId: string;
  eventId: string;
  reason: string;
};

export type ControlMigrationReport = {
  repairedOwners: number;
  repairedRoles: number;
  skippedRoleRepairs: RoleRepairSkip[];
  controllersBackfilled: number;
};

type TakeControlChange = {
  user_id?: unknown;
  from?: unknown;
  to?: unknown;
};

/**
 * Same logic as the old UI deriveCurrentPilot:
 * latest take_control event → else role=pilot → else owner.
 */
export function deriveControllerUserId(
  members: Array<{ userId: string; role: string }>,
  events: Array<{
    eventType: string;
    payload: Record<string, unknown>;
  }>
): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.eventType !== "role_change") continue;
    if (e.payload.action !== "take_control") continue;
    const id =
      typeof e.payload.new_pilot_user_id === "string"
        ? e.payload.new_pilot_user_id
        : null;
    if (!id) continue;
    if (members.some((m) => m.userId === id)) return id;
  }
  const pilot = members.find((m) => m.role === "pilot");
  if (pilot) return pilot.userId;
  const owner = members.find((m) => m.role === "owner");
  if (owner) return owner.userId;
  return null;
}

/**
 * Restore roles rewritten by legacy take-control, repair demoted owners,
 * backfill controller_user_id from deriveCurrentPilot logic.
 */
export async function runControlV2Migration(): Promise<ControlMigrationReport> {
  const skippedRoleRepairs: RoleRepairSkip[] = [];
  let repairedRoles = 0;

  // --- 1) Restore earliest "from" role per (session, user) from take_control changes ---
  const takeControlEvents = await db
    .select({
      id: sessionEvents.id,
      sessionId: sessionEvents.sessionId,
      payload: sessionEvents.payload,
      sequenceNumber: sessionEvents.sequenceNumber,
    })
    .from(sessionEvents)
    .where(eq(sessionEvents.eventType, "role_change"))
    .orderBy(asc(sessionEvents.sequenceNumber));

  /** Earliest from-role per session+user from take_control changes[]. */
  const earliestFrom = new Map<string, string>();

  for (const event of takeControlEvents) {
    const payload = event.payload as Record<string, unknown>;
    if (payload.action !== "take_control") continue;
    const changes = Array.isArray(payload.changes)
      ? (payload.changes as TakeControlChange[])
      : [];

    for (const change of changes) {
      const userId =
        typeof change.user_id === "string" ? change.user_id : null;
      if (!userId) {
        skippedRoleRepairs.push({
          sessionId: event.sessionId,
          userId: "unknown",
          eventId: event.id,
          reason: "missing user_id in changes[]",
        });
        continue;
      }
      if (typeof change.from !== "string" || !change.from) {
        skippedRoleRepairs.push({
          sessionId: event.sessionId,
          userId,
          eventId: event.id,
          reason: 'missing "from" role in changes[]',
        });
        continue;
      }
      const key = `${event.sessionId}:${userId}`;
      if (!earliestFrom.has(key)) {
        earliestFrom.set(key, change.from);
      }
    }
  }

  for (const [key, fromRole] of earliestFrom) {
    const [sessionId, userId] = key.split(":");
    const [row] = await db
      .select()
      .from(sessionMembers)
      .where(
        and(
          eq(sessionMembers.sessionId, sessionId),
          eq(sessionMembers.userId, userId)
        )
      )
      .limit(1);
    if (!row) continue;
    if (row.role === fromRole) continue;
    // Never demote a restored owner repair target away from owner later —
    // owner repair runs after this. Here we restore the earliest from.
    await db
      .update(sessionMembers)
      .set({ role: fromRole })
      .where(
        and(
          eq(sessionMembers.sessionId, sessionId),
          eq(sessionMembers.userId, userId)
        )
      );
    repairedRoles += 1;
  }

  // --- 2) Owner repair: creator must have role owner ---
  const demotedOwnerRows = await db
    .select({
      sessionId: sessions.id,
      createdBy: sessions.createdBy,
      role: sessionMembers.role,
    })
    .from(sessions)
    .innerJoin(
      sessionMembers,
      and(
        eq(sessionMembers.sessionId, sessions.id),
        eq(sessionMembers.userId, sessions.createdBy)
      )
    )
    .where(
      and(
        sql`${sessions.createdBy} IS NOT NULL`,
        ne(sessionMembers.role, "owner")
      )
    );

  let repairedOwners = 0;
  for (const row of demotedOwnerRows) {
    if (!row.createdBy) continue;
    await db
      .update(sessionMembers)
      .set({ role: "owner" })
      .where(
        and(
          eq(sessionMembers.sessionId, row.sessionId),
          eq(sessionMembers.userId, row.createdBy)
        )
      );
    repairedOwners += 1;
  }

  // Also add owner membership if creator has no membership row
  const allWithCreator = await db
    .select({ id: sessions.id, createdBy: sessions.createdBy })
    .from(sessions)
    .where(sql`${sessions.createdBy} IS NOT NULL`);

  for (const row of allWithCreator) {
    if (!row.createdBy) continue;
    const [mem] = await db
      .select()
      .from(sessionMembers)
      .where(
        and(
          eq(sessionMembers.sessionId, row.id),
          eq(sessionMembers.userId, row.createdBy)
        )
      )
      .limit(1);
    if (!mem) {
      await db.insert(sessionMembers).values({
        sessionId: row.id,
        userId: row.createdBy,
        role: "owner",
      });
      repairedOwners += 1;
    }
  }

  // --- 3) Backfill controller_user_id ---
  const allSessions = await db
    .select({
      id: sessions.id,
      controllerUserId: sessions.controllerUserId,
    })
    .from(sessions)
    .where(isNull(sessions.controllerUserId));

  let controllersBackfilled = 0;
  for (const session of allSessions) {
    const members = await db
      .select({
        userId: sessionMembers.userId,
        role: sessionMembers.role,
      })
      .from(sessionMembers)
      .where(eq(sessionMembers.sessionId, session.id));

    const events = await db
      .select({
        eventType: sessionEvents.eventType,
        payload: sessionEvents.payload,
        sequenceNumber: sessionEvents.sequenceNumber,
      })
      .from(sessionEvents)
      .where(eq(sessionEvents.sessionId, session.id))
      .orderBy(asc(sessionEvents.sequenceNumber));

    const controllerUserId = deriveControllerUserId(
      members,
      events.map((e) => ({
        eventType: e.eventType,
        payload: e.payload as Record<string, unknown>,
      }))
    );

    if (!controllerUserId) continue;

    await db
      .update(sessions)
      .set({ controllerUserId })
      .where(and(eq(sessions.id, session.id), isNull(sessions.controllerUserId)));
    controllersBackfilled += 1;
  }

  // Ensure control_mode is set (column default handles new rows)
  await db
    .update(sessions)
    .set({ controlMode: "request" })
    .where(sql`${sessions.controlMode} IS NULL OR ${sessions.controlMode} = ''`);

  return {
    repairedOwners,
    repairedRoles,
    skippedRoleRepairs,
    controllersBackfilled,
  };
}

/** Convenience: sessions that still lack a controller after migrate. */
export async function countSessionsWithoutController(): Promise<number> {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(isNull(sessions.controllerUserId));
  return rows.length;
}
