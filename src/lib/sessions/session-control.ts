/**
 * Session control v2 — role vs controller split.
 * Control actions NEVER rewrite session_members.role.
 */
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { controlRequests, sessionMembers, sessions } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import type { AppUser } from "@/lib/auth";
import { appendSessionEvent, type SessionEventRow } from "@/lib/sessions/events";
import { isGuestClerkId } from "@/lib/guest-auth";
import { listSessionMembers } from "@/lib/sessions/sessions";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

function assertControllerExpected(
  actual: string | null,
  expected: string | null | undefined
): void {
  const expectedNorm = expected ?? null;
  if (actual !== expectedNorm) {
    throw new AuthError("Control changed, refresh", 409, {
      code: "control_cas_mismatch",
      details: {
        actualControllerUserId: actual,
        expectedControllerUserId: expectedNorm,
      },
    });
  }
}

export const CONTROL_MODES = ["open", "request", "locked"] as const;
export type ControlMode = (typeof CONTROL_MODES)[number];

export const DRIVER_ROLES = new Set(["owner", "pilot", "co_pilot"]);

export const REQUEST_TTL_MS = 60_000;
export const IDLE_ACTIVE_MS = 2 * 60_000;
export const IDLE_SEEN_MS = 60_000;
export const DENY_COOLDOWN_MS = 30_000;
export const LAST_SEEN_THROTTLE_MS = 30_000;

export type ControlGrantVia =
  | "approve"
  | "auto_idle"
  | "owner_take"
  | "open_take"
  | "empty_seat"
  | "hand_to"
  | "revoke"
  | "release";

export type ControlRequestPublic = {
  id: string;
  requesterUserId: string;
  requesterName: string | null;
  requesterRole: string | null;
  status: string;
  createdAt: string;
  expiresAt: string;
};

export type SessionControlState = {
  mode: ControlMode;
  controller: {
    userId: string;
    name: string | null;
    email: string | null;
    role: string;
  } | null;
  pendingRequests: ControlRequestPublic[];
  myCooldownUntil: string | null;
  myPendingRequestId: string | null;
};

function isControlMode(v: string): v is ControlMode {
  return (CONTROL_MODES as readonly string[]).includes(v);
}

function labelFor(
  members: Awaited<ReturnType<typeof listSessionMembers>>,
  userId: string | null
): string | null {
  if (!userId) return null;
  const m = members.find((row) => row.userId === userId);
  return m?.name?.trim() || m?.email?.trim() || userId.slice(0, 8);
}

export function isEligibleDriver(role: string): boolean {
  return DRIVER_ROLES.has(role);
}

export function isControllerIdle(opts: {
  lastActiveAt: Date | null;
  lastSeenAt: Date | null;
  now?: Date;
}): boolean {
  const now = opts.now ?? new Date();
  const activeAge = opts.lastActiveAt
    ? now.getTime() - opts.lastActiveAt.getTime()
    : Number.POSITIVE_INFINITY;
  const seenAge = opts.lastSeenAt
    ? now.getTime() - opts.lastSeenAt.getTime()
    : Number.POSITIVE_INFINITY;
  return activeAge > IDLE_ACTIVE_MS && seenAge > IDLE_SEEN_MS;
}

/** Throttled presence bump (SSE connect + heartbeat). */
export async function touchLastSeen(
  sessionId: string,
  userId: string
): Promise<void> {
  const now = new Date();
  const throttleBefore = new Date(now.getTime() - LAST_SEEN_THROTTLE_MS);
  await db
    .update(sessionMembers)
    .set({ lastSeenAt: now })
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.userId, userId),
        or(
          isNull(sessionMembers.lastSeenAt),
          lt(sessionMembers.lastSeenAt, throttleBefore)
        )
      )
    );
}

/** Meaningful activity bump. */
export async function touchLastActive(
  sessionId: string,
  userId: string
): Promise<void> {
  const now = new Date();
  await db
    .update(sessionMembers)
    .set({ lastActiveAt: now, lastSeenAt: now })
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.userId, userId)
      )
    );
}

async function lockSession(tx: Tx, sessionId: string) {
  const locked = await tx
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .for("update");
  if (locked.length === 0) {
    throw new AuthError("Session not found", 404);
  }
  return locked[0];
}

async function getMember(
  tx: Tx,
  sessionId: string,
  userId: string
) {
  const [row] = await tx
    .select()
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.userId, userId)
      )
    )
    .limit(1);
  return row ?? null;
}

async function getOwnerMember(tx: Tx, sessionId: string) {
  const [row] = await tx
    .select()
    .from(sessionMembers)
    .where(
      and(
        eq(sessionMembers.sessionId, sessionId),
        eq(sessionMembers.role, "owner")
      )
    )
    .limit(1);
  return row ?? null;
}

async function setController(
  tx: Tx,
  sessionId: string,
  controllerUserId: string | null
) {
  await tx
    .update(sessions)
    .set({ controllerUserId })
    .where(eq(sessions.id, sessionId));
}

/**
 * If seat is empty, assign Owner as controller (no event — silent fill).
 * Returns the controller user id after ensure.
 */
async function ensureControllerFilled(
  tx: Tx,
  session: typeof sessions.$inferSelect
): Promise<string | null> {
  if (session.controllerUserId) {
    const stillMember = await getMember(
      tx,
      session.id,
      session.controllerUserId
    );
    if (stillMember && isEligibleDriver(stillMember.role)) {
      return session.controllerUserId;
    }
  }
  const owner = await getOwnerMember(tx, session.id);
  if (owner) {
    await setController(tx, session.id, owner.userId);
    return owner.userId;
  }
  await setController(tx, session.id, null);
  return null;
}

async function emitControlEvent(opts: {
  sessionId: string;
  eventType: string;
  actorId: string | null;
  payload: Record<string, unknown>;
}): Promise<SessionEventRow> {
  return appendSessionEvent({
    sessionId: opts.sessionId,
    eventType: opts.eventType,
    actorId: opts.actorId,
    actorType: "human",
    payload: opts.payload,
  });
}

async function grantControl(opts: {
  sessionId: string;
  newControllerUserId: string;
  actorId: string | null;
  via: ControlGrantVia;
  requestId?: string | null;
  emitReleased?: boolean;
}): Promise<SessionEventRow> {
  const members = await listSessionMembers(opts.sessionId);
  const targetName = labelFor(members, opts.newControllerUserId);

  await db
    .update(sessions)
    .set({ controllerUserId: opts.newControllerUserId })
    .where(eq(sessions.id, opts.sessionId));

  return emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_granted",
    actorId: opts.actorId,
    payload: {
      target_user_id: opts.newControllerUserId,
      target_name: targetName,
      via: opts.via,
      request_id: opts.requestId ?? null,
    },
  });
}

/** Evaluate pending request expiry / auto-grant for one session. */
export async function evaluatePendingControlRequests(
  sessionId: string
): Promise<{ expired: number; autoGranted: number }> {
  const now = new Date();
  type ReqRow = typeof controlRequests.$inferSelect;
  const box: { autoGrantedReq: ReqRow | null } = { autoGrantedReq: null };
  const expiredReqs: ReqRow[] = [];

  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, sessionId);
    const mode = isControlMode(locked.controlMode)
      ? locked.controlMode
      : "request";
    if (mode !== "request") return;

    const pending = await tx
      .select()
      .from(controlRequests)
      .where(
        and(
          eq(controlRequests.sessionId, sessionId),
          eq(controlRequests.status, "pending")
        )
      )
      .orderBy(asc(controlRequests.createdAt));

    if (pending.length === 0) return;

    const controllerMember = locked.controllerUserId
      ? await getMember(tx, sessionId, locked.controllerUserId)
      : null;

    const idle = controllerMember
      ? isControllerIdle({
          lastActiveAt: controllerMember.lastActiveAt,
          lastSeenAt: controllerMember.lastSeenAt,
          now,
        })
      : true;

    for (const req of pending) {
      if (req.expiresAt.getTime() > now.getTime()) continue;

      if (idle && !box.autoGrantedReq) {
        await tx
          .update(controlRequests)
          .set({
            status: "auto_granted",
            resolvedAt: now,
            resolvedByUserId: null,
          })
          .where(eq(controlRequests.id, req.id));
        await setController(tx, sessionId, req.requesterUserId);
        box.autoGrantedReq = req;
        continue;
      }

      if (!idle) {
        await tx
          .update(controlRequests)
          .set({
            status: "expired",
            resolvedAt: now,
          })
          .where(eq(controlRequests.id, req.id));
        expiredReqs.push(req);
      }
      // If we already auto-granted one, leave remaining pending for the new controller.
    }
  });

  const members = await listSessionMembers(sessionId);

  if (box.autoGrantedReq) {
    await emitControlEvent({
      sessionId,
      eventType: "control_granted",
      actorId: null,
      payload: {
        target_user_id: box.autoGrantedReq.requesterUserId,
        target_name: labelFor(members, box.autoGrantedReq.requesterUserId),
        via: "auto_idle",
        request_id: box.autoGrantedReq.id,
        actor: "system",
      },
    });
  }

  for (const req of expiredReqs) {
    await emitControlEvent({
      sessionId,
      eventType: "control_expired",
      actorId: null,
      payload: {
        target_user_id: req.requesterUserId,
        target_name: labelFor(members, req.requesterUserId),
        request_id: req.id,
      },
    });
  }

  return {
    expired: expiredReqs.length,
    autoGranted: box.autoGrantedReq ? 1 : 0,
  };
}

/**
 * Cron entry: evaluate pending requests across sessions that have any pending.
 */
export async function runScheduledControlExpiry(): Promise<{
  sessions: number;
  expired: number;
  autoGranted: number;
}> {
  const pendingSessions = await db
    .selectDistinct({ sessionId: controlRequests.sessionId })
    .from(controlRequests)
    .where(eq(controlRequests.status, "pending"));

  let expired = 0;
  let autoGranted = 0;
  for (const row of pendingSessions) {
    try {
      const result = await evaluatePendingControlRequests(row.sessionId);
      expired += result.expired;
      autoGranted += result.autoGranted;
    } catch (error) {
      console.error("[control expiry]", row.sessionId, error);
    }
  }
  return { sessions: pendingSessions.length, expired, autoGranted };
}

async function myCooldownUntil(
  sessionId: string,
  userId: string
): Promise<Date | null> {
  const [denied] = await db
    .select()
    .from(controlRequests)
    .where(
      and(
        eq(controlRequests.sessionId, sessionId),
        eq(controlRequests.requesterUserId, userId),
        eq(controlRequests.status, "denied")
      )
    )
    .orderBy(sql`${controlRequests.resolvedAt} DESC NULLS LAST`)
    .limit(1);

  if (!denied?.resolvedAt) return null;
  const until = new Date(denied.resolvedAt.getTime() + DENY_COOLDOWN_MS);
  if (until.getTime() <= Date.now()) return null;
  return until;
}

export async function getSessionControlState(
  sessionId: string,
  viewerUserId: string
): Promise<SessionControlState> {
  await evaluatePendingControlRequests(sessionId);

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!session) throw new AuthError("Session not found", 404);

  // Fill empty seat silently for reads
  if (!session.controllerUserId) {
    await db.transaction(async (tx) => {
      const locked = await lockSession(tx, sessionId);
      await ensureControllerFilled(tx, locked);
    });
  }

  const [fresh] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  const members = await listSessionMembers(sessionId);
  const mode: ControlMode = isControlMode(fresh!.controlMode)
    ? fresh!.controlMode
    : "request";

  let controller: SessionControlState["controller"] = null;
  if (fresh?.controllerUserId) {
    const m = members.find((row) => row.userId === fresh.controllerUserId);
    if (m) {
      controller = {
        userId: m.userId,
        name: m.name,
        email: m.email,
        role: m.role,
      };
    }
  }

  const pendingRows = await db
    .select()
    .from(controlRequests)
    .where(
      and(
        eq(controlRequests.sessionId, sessionId),
        eq(controlRequests.status, "pending")
      )
    )
    .orderBy(asc(controlRequests.createdAt));

  const pendingRequests: ControlRequestPublic[] = pendingRows.map((r) => {
    const m = members.find((row) => row.userId === r.requesterUserId);
    return {
      id: r.id,
      requesterUserId: r.requesterUserId,
      requesterName: m?.name ?? null,
      requesterRole: m?.role ?? null,
      status: r.status,
      createdAt: r.createdAt?.toISOString() ?? new Date().toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    };
  });

  const myPending =
    pendingRows.find((r) => r.requesterUserId === viewerUserId) ?? null;
  const cooldown = await myCooldownUntil(sessionId, viewerUserId);

  return {
    mode,
    controller,
    pendingRequests,
    myCooldownUntil: cooldown?.toISOString() ?? null,
    myPendingRequestId: myPending?.id ?? null,
  };
}

/** Assert caller is the current controller (after empty-seat fill). */
export async function assertIsController(
  sessionId: string,
  userId: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, sessionId);
    const controllerId = await ensureControllerFilled(tx, locked);
    if (controllerId !== userId) {
      throw new AuthError(
        "Forbidden: only the current controller can perform this action",
        403
      );
    }
  });
}

/**
 * Owner accepting a suggestion while not controlling → auto owner_take first.
 * Returns true if control was taken.
 */
export async function ensureOwnerControlForAccept(opts: {
  sessionId: string;
  actor: AppUser;
  actorRole: string;
}): Promise<{ tookControl: boolean; event: SessionEventRow | null }> {
  if (opts.actorRole !== "owner") {
    await assertIsController(opts.sessionId, opts.actor.id);
    return { tookControl: false, event: null };
  }

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, opts.sessionId))
    .limit(1);
  if (!session) throw new AuthError("Session not found", 404);

  if (session.controllerUserId === opts.actor.id) {
    return { tookControl: false, event: null };
  }

  const event = await takeControl({
    sessionId: opts.sessionId,
    actor: opts.actor,
    actorRole: "owner",
  });
  return { tookControl: true, event };
}

export async function setControlMode(opts: {
  sessionId: string;
  actor: AppUser;
  mode: ControlMode;
}): Promise<{ mode: ControlMode; event: SessionEventRow }> {
  if (isGuestClerkId(opts.actor.clerkId)) {
    throw new AuthError("Guests cannot change control mode", 403);
  }

  const member = await getMember(db, opts.sessionId, opts.actor.id);
  if (!member || member.role !== "owner") {
    throw new AuthError("Forbidden: only the Owner can change control mode", 403);
  }

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, opts.sessionId))
    .limit(1);
  if (!session) throw new AuthError("Session not found", 404);

  const from = isControlMode(session.controlMode)
    ? session.controlMode
    : "request";

  await db
    .update(sessions)
    .set({ controlMode: opts.mode })
    .where(eq(sessions.id, opts.sessionId));

  await touchLastActive(opts.sessionId, opts.actor.id);

  const event = await emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_mode_changed",
    actorId: opts.actor.id,
    payload: { from, to: opts.mode },
  });

  return { mode: opts.mode, event };
}

export async function takeControl(opts: {
  sessionId: string;
  actor: AppUser;
  actorRole: string;
  /**
   * Compare-and-set: what the client believes the current controller is.
   * Owner take skips this check (override). Others get 409 on mismatch.
   */
  expectedControllerUserId?: string | null;
}): Promise<SessionEventRow> {
  if (isGuestClerkId(opts.actor.clerkId)) {
    throw new AuthError("Guests cannot take control", 403);
  }
  if (!isEligibleDriver(opts.actorRole)) {
    throw new AuthError(
      `Forbidden: role '${opts.actorRole}' cannot take control`,
      403
    );
  }

  let via: ControlGrantVia = "open_take";
  let changed = false;

  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, opts.sessionId);
    if (locked.status === "completed") {
      throw new AuthError("completed", 409, { code: "completed" });
    }
    const mode = isControlMode(locked.controlMode)
      ? locked.controlMode
      : "request";

    if (locked.controllerUserId === opts.actor.id) {
      throw new AuthError("Conflict: you already hold control", 409);
    }

    // Owner override skips CAS; everyone else must match expected.
    if (opts.actorRole !== "owner") {
      assertControllerExpected(
        locked.controllerUserId,
        opts.expectedControllerUserId
      );
    }

    // Empty seat: anyone eligible (except Locked — Owner only)
    const seatEmpty = !locked.controllerUserId;
    if (seatEmpty) {
      if (mode === "locked" && opts.actorRole !== "owner") {
        throw new AuthError(
          "Forbidden: control is locked — only the Owner can take the empty seat",
          403
        );
      }
      via = "empty_seat";
      await setController(tx, opts.sessionId, opts.actor.id);
      changed = true;
      return;
    }

    if (opts.actorRole === "owner") {
      via = "owner_take";
      await setController(tx, opts.sessionId, opts.actor.id);
      changed = true;
      return;
    }

    if (mode === "locked") {
      throw new AuthError(
        "Conflict: control is locked by the Owner",
        409
      );
    }

    if (mode === "request") {
      throw new AuthError(
        "Conflict: use Request control in Request mode",
        409
      );
    }

    // Open mode — Pilot / Co-Pilot instant take
    via = "open_take";
    await setController(tx, opts.sessionId, opts.actor.id);
    changed = true;
  });

  if (!changed) {
    throw new AuthError("Conflict: control unchanged", 409);
  }

  await touchLastActive(opts.sessionId, opts.actor.id);

  // Cancel actor's own pending requests
  await db
    .update(controlRequests)
    .set({
      status: "cancelled",
      resolvedAt: new Date(),
      resolvedByUserId: opts.actor.id,
    })
    .where(
      and(
        eq(controlRequests.sessionId, opts.sessionId),
        eq(controlRequests.requesterUserId, opts.actor.id),
        eq(controlRequests.status, "pending")
      )
    );

  return grantControl({
    sessionId: opts.sessionId,
    newControllerUserId: opts.actor.id,
    actorId: opts.actor.id,
    via,
  });
}

export async function requestControl(opts: {
  sessionId: string;
  actor: AppUser;
  actorRole: string;
}): Promise<{ request: typeof controlRequests.$inferSelect; event: SessionEventRow }> {
  if (isGuestClerkId(opts.actor.clerkId)) {
    throw new AuthError("Guests cannot request control", 403);
  }
  if (opts.actorRole !== "pilot" && opts.actorRole !== "co_pilot") {
    throw new AuthError(
      "Forbidden: only Pilot or Co-Pilot can request control",
      403
    );
  }

  await evaluatePendingControlRequests(opts.sessionId);

  const cooldown = await myCooldownUntil(opts.sessionId, opts.actor.id);
  if (cooldown) {
    throw new AuthError("Too many requests — cooldown active", 429, {
      code: "control_cooldown",
      details: { myCooldownUntil: cooldown.toISOString() },
    });
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + REQUEST_TTL_MS);
  const createdBox: { row: typeof controlRequests.$inferSelect | null } = { row: null };

  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, opts.sessionId);
    if (locked.status === "completed") {
      throw new AuthError("completed", 409, { code: "completed" });
    }
    const mode = isControlMode(locked.controlMode)
      ? locked.controlMode
      : "request";

    if (mode !== "request") {
      throw new AuthError(
        `Conflict: control mode is '${mode}', not request`,
        409
      );
    }

    if (locked.controllerUserId === opts.actor.id) {
      throw new AuthError("Conflict: you already hold control", 409);
    }

    // Empty seat → take instantly instead
    if (!locked.controllerUserId) {
      throw new AuthError(
        "Conflict: seat is empty — use Take control",
        409
      );
    }

    const [existing] = await tx
      .select()
      .from(controlRequests)
      .where(
        and(
          eq(controlRequests.sessionId, opts.sessionId),
          eq(controlRequests.requesterUserId, opts.actor.id),
          eq(controlRequests.status, "pending")
        )
      )
      .limit(1);

    if (existing) {
      throw new AuthError(
        "Too many requests — you already have a pending request",
        429,
        { code: "control_duplicate_request" }
      );
    }

    const [row] = await tx
      .insert(controlRequests)
      .values({
        sessionId: opts.sessionId,
        requesterUserId: opts.actor.id,
        status: "pending",
        expiresAt,
      })
      .returning();
    createdBox.row = row;
  });

  if (!createdBox.row) throw new AuthError("Failed to create control request", 500);

  await touchLastActive(opts.sessionId, opts.actor.id);

  const members = await listSessionMembers(opts.sessionId);
  const event = await emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_requested",
    actorId: opts.actor.id,
    payload: {
      request_id: createdBox.row.id,
      requester_name: labelFor(members, opts.actor.id),
      requester_role: opts.actorRole,
    },
  });

  return { request: createdBox.row, event };
}

export async function respondControlRequest(opts: {
  sessionId: string;
  actor: AppUser;
  actorRole: string;
  requestId: string;
  decision: "approve" | "deny";
}): Promise<SessionEventRow> {
  if (isGuestClerkId(opts.actor.clerkId)) {
    throw new AuthError("Guests cannot respond to control requests", 403);
  }

  let requesterUserId: string | null = null;
  let granted = false;

  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, opts.sessionId);
    const isOwner = opts.actorRole === "owner";
    const isController = locked.controllerUserId === opts.actor.id;
    if (!isOwner && !isController) {
      throw new AuthError(
        "Forbidden: only the current controller or Owner can respond",
        403
      );
    }

    const [req] = await tx
      .select()
      .from(controlRequests)
      .where(
        and(
          eq(controlRequests.id, opts.requestId),
          eq(controlRequests.sessionId, opts.sessionId)
        )
      )
      .for("update");

    if (!req || req.status !== "pending") {
      throw new AuthError("Conflict: request not found or already resolved", 409);
    }

    requesterUserId = req.requesterUserId;
    const now = new Date();

    if (opts.decision === "approve") {
      const target = await getMember(
        tx,
        opts.sessionId,
        req.requesterUserId
      );
      if (!target || !isEligibleDriver(target.role)) {
        throw new AuthError(
          "Conflict: requester is no longer eligible to drive",
          409
        );
      }
      await tx
        .update(controlRequests)
        .set({
          status: "approved",
          resolvedAt: now,
          resolvedByUserId: opts.actor.id,
        })
        .where(eq(controlRequests.id, req.id));
      await setController(tx, opts.sessionId, req.requesterUserId);
      granted = true;
    } else {
      await tx
        .update(controlRequests)
        .set({
          status: "denied",
          resolvedAt: now,
          resolvedByUserId: opts.actor.id,
        })
        .where(eq(controlRequests.id, req.id));
    }
  });

  await touchLastActive(opts.sessionId, opts.actor.id);
  const members = await listSessionMembers(opts.sessionId);

  if (granted && requesterUserId) {
    return emitControlEvent({
      sessionId: opts.sessionId,
      eventType: "control_granted",
      actorId: opts.actor.id,
      payload: {
        target_user_id: requesterUserId,
        target_name: labelFor(members, requesterUserId),
        via: "approve",
        request_id: opts.requestId,
      },
    });
  }

  return emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_denied",
    actorId: opts.actor.id,
    payload: {
      target_user_id: requesterUserId,
      target_name: labelFor(members, requesterUserId),
      request_id: opts.requestId,
    },
  });
}

export async function cancelControlRequest(opts: {
  sessionId: string;
  actor: AppUser;
  requestId: string;
}): Promise<SessionEventRow | null> {
  const now = new Date();
  await db.transaction(async (tx) => {
    const [req] = await tx
      .select()
      .from(controlRequests)
      .where(
        and(
          eq(controlRequests.id, opts.requestId),
          eq(controlRequests.sessionId, opts.sessionId)
        )
      )
      .for("update");

    if (!req || req.status !== "pending") {
      throw new AuthError("Conflict: request not found or already resolved", 409);
    }
    if (req.requesterUserId !== opts.actor.id) {
      throw new AuthError("Forbidden: only the requester can cancel", 403);
    }

    await tx
      .update(controlRequests)
      .set({
        status: "cancelled",
        resolvedAt: now,
        resolvedByUserId: opts.actor.id,
      })
      .where(eq(controlRequests.id, req.id));
  });

  await touchLastActive(opts.sessionId, opts.actor.id);
  return null;
}

export async function releaseControl(opts: {
  sessionId: string;
  actor: AppUser;
}): Promise<SessionEventRow> {
  let newController: string | null = null;

  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, opts.sessionId);
    if (locked.controllerUserId !== opts.actor.id) {
      throw new AuthError(
        "Forbidden: only the current controller can release",
        403
      );
    }
    const owner = await getOwnerMember(tx, opts.sessionId);
    // Prefer owner if present and not the releaser? Spec: seat returns to
    // Owner if present, otherwise empty. If releaser IS owner, empty? Or stay?
    // "Seat returns to the Owner if present" — if owner releases, they're
    // present, so control stays with owner... Spec says release returns to
    // Owner if present. If controller is Owner releasing, Owner is present →
    // still Owner. That's a no-op. More natural: if releaser is owner, empty
    // seat OR stay. Spec: "Seat returns to the Owner if present, otherwise
    // becomes empty". If Owner releases, Owner is present → Owner keeps it.
    // That's useless. Interpret: return to Owner if Owner != releaser and
    // present; else empty.
    if (owner && owner.userId !== opts.actor.id) {
      newController = owner.userId;
    } else {
      newController = null;
    }
    await setController(tx, opts.sessionId, newController);
  });

  await touchLastActive(opts.sessionId, opts.actor.id);
  const members = await listSessionMembers(opts.sessionId);

  const released = await emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_released",
    actorId: opts.actor.id,
    payload: {},
  });

  if (newController) {
    await grantControl({
      sessionId: opts.sessionId,
      newControllerUserId: newController,
      actorId: opts.actor.id,
      via: "release",
    });
  }

  return released;
}

export async function handControlTo(opts: {
  sessionId: string;
  actor: AppUser;
  actorRole: string;
  targetUserId: string;
  expectedControllerUserId?: string | null;
}): Promise<SessionEventRow> {
  if (isGuestClerkId(opts.actor.clerkId)) {
    throw new AuthError("Guests cannot hand off control", 403);
  }

  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, opts.sessionId);
    assertControllerExpected(
      locked.controllerUserId,
      opts.expectedControllerUserId
    );

    const mode = isControlMode(locked.controlMode)
      ? locked.controlMode
      : "request";
    const isOwner = opts.actorRole === "owner";
    const isController = locked.controllerUserId === opts.actor.id;

    if (mode === "locked" && !isOwner) {
      throw new AuthError(
        "Forbidden: only the Owner can hand off in Locked mode",
        403
      );
    }
    if (!isOwner && !isController) {
      throw new AuthError(
        "Forbidden: only the current controller or Owner can hand off",
        403
      );
    }

    const target = await getMember(
      tx,
      opts.sessionId,
      opts.targetUserId
    );
    if (!target || !isEligibleDriver(target.role)) {
      throw new AuthError(
        "Conflict: target must be an eligible driver (Owner/Pilot/Co-Pilot)",
        409
      );
    }

    if (locked.controllerUserId === opts.targetUserId) {
      throw new AuthError("Conflict: target already holds control", 409);
    }

    await setController(tx, opts.sessionId, opts.targetUserId);
  });

  await touchLastActive(opts.sessionId, opts.actor.id);
  const members = await listSessionMembers(opts.sessionId);

  await emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_handed",
    actorId: opts.actor.id,
    payload: {
      target_user_id: opts.targetUserId,
      target_name: labelFor(members, opts.targetUserId),
    },
  });

  return grantControl({
    sessionId: opts.sessionId,
    newControllerUserId: opts.targetUserId,
    actorId: opts.actor.id,
    via: "hand_to",
  });
}

export async function revokeControl(opts: {
  sessionId: string;
  actor: AppUser;
  actorRole: string;
  expectedControllerUserId?: string | null;
}): Promise<SessionEventRow> {
  if (isGuestClerkId(opts.actor.clerkId)) {
    throw new AuthError("Guests cannot revoke control", 403);
  }

  let previousController: string | null = null;

  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, opts.sessionId);
    assertControllerExpected(
      locked.controllerUserId,
      opts.expectedControllerUserId
    );
    previousController = locked.controllerUserId;

    if (!locked.controllerUserId) {
      throw new AuthError("Conflict: no one currently holds control", 409);
    }
    if (locked.controllerUserId === opts.actor.id) {
      throw new AuthError("Conflict: you already hold control", 409);
    }

    const current = await getMember(
      tx,
      opts.sessionId,
      locked.controllerUserId
    );

    if (opts.actorRole === "owner") {
      await setController(tx, opts.sessionId, opts.actor.id);
      return;
    }

    if (opts.actorRole === "pilot") {
      if (!current || current.role !== "co_pilot") {
        throw new AuthError(
          "Forbidden: a Pilot can only revoke a Co-Pilot controller",
          403
        );
      }
      await setController(tx, opts.sessionId, opts.actor.id);
      return;
    }

    throw new AuthError(
      "Forbidden: only Owner or Pilot (vs Co-Pilot) can revoke",
      403
    );
  });

  await touchLastActive(opts.sessionId, opts.actor.id);
  const members = await listSessionMembers(opts.sessionId);

  await emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_revoked",
    actorId: opts.actor.id,
    payload: {
      target_user_id: previousController,
      target_name: labelFor(members, previousController),
      reason: "manual_revoke",
    },
  });

  return grantControl({
    sessionId: opts.sessionId,
    newControllerUserId: opts.actor.id,
    actorId: opts.actor.id,
    via: "revoke",
  });
}

/**
 * When a member is downgraded away from a driver role while controlling,
 * return control to Owner and emit control_revoked (actor = system).
 */
export async function onMemberRoleChanged(opts: {
  sessionId: string;
  targetUserId: string;
  newRole: string;
}): Promise<void> {
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, opts.sessionId))
    .limit(1);
  if (!session) return;
  if (session.controllerUserId !== opts.targetUserId) return;
  if (isEligibleDriver(opts.newRole)) return;

  let ownerId: string | null = null;
  await db.transaction(async (tx) => {
    const locked = await lockSession(tx, opts.sessionId);
    if (locked.controllerUserId !== opts.targetUserId) return;
    const owner = await getOwnerMember(tx, opts.sessionId);
    ownerId = owner?.userId ?? null;
    await setController(tx, opts.sessionId, ownerId);
  });

  const members = await listSessionMembers(opts.sessionId);
  await emitControlEvent({
    sessionId: opts.sessionId,
    eventType: "control_revoked",
    actorId: null,
    payload: {
      actor: "system",
      target_user_id: opts.targetUserId,
      target_name: labelFor(members, opts.targetUserId),
      reason: "role_downgrade",
      new_controller_user_id: ownerId,
    },
  });

  if (ownerId) {
    await grantControl({
      sessionId: opts.sessionId,
      newControllerUserId: ownerId,
      actorId: null,
      via: "revoke",
    });
  }
}

/** Set controller on new session create (creator = owner = controller). */
export async function initSessionController(
  sessionId: string,
  ownerUserId: string
): Promise<void> {
  await db
    .update(sessions)
    .set({
      controllerUserId: ownerUserId,
      controlMode: "request",
    })
    .where(eq(sessions.id, sessionId));
}
