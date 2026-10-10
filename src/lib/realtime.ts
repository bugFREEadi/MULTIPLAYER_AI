import Redis from "ioredis";
import type { SessionEventRow } from "@/lib/sessions/events";
import type { LiveSessionEventPayload } from "@/lib/realtime-types";

export type { LiveSessionEventPayload } from "@/lib/realtime-types";

const globalForRedis = globalThis as unknown as {
  redisPublisher?: Redis;
};

function redisUrl() {
  return process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
}

/** Shared publisher connection (lazy). */
export function getRedisPublisher(): Redis {
  if (!globalForRedis.redisPublisher) {
    globalForRedis.redisPublisher = new Redis(redisUrl(), {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
  }
  return globalForRedis.redisPublisher;
}

/** Fresh subscriber — ioredis requires a dedicated connection for SUBSCRIBE. */
export function createRedisSubscriber(): Redis {
  return new Redis(redisUrl(), {
    maxRetriesPerRequest: null,
    lazyConnect: true,
  });
}

export function sessionChannel(sessionId: string) {
  return `session:${sessionId}`;
}

/** Bumped after an access commit. Live streams compare this before delivering. */
export function sessionAccessGenKey(sessionId: string) {
  return `session-access-gen:${sessionId}`;
}

async function publisherReady() {
  const publisher = getRedisPublisher();
  if (publisher.status !== "ready") {
    await publisher.connect();
  }
  return publisher;
}

export async function readSessionAccessGeneration(
  sessionId: string
): Promise<number> {
  const publisher = await publisherReady();
  const raw = await publisher.get(sessionAccessGenKey(sessionId));
  const generation = raw ? Number(raw) : 0;
  return Number.isFinite(generation) ? generation : 0;
}

/**
 * After the DB commit for an access change. INCR is visible before the
 * pub/sub message, so a session event that arrives first still sees the
 * new generation and is held for a re-read.
 */
export async function signalSessionAccess(sessionId: string): Promise<void> {
  try {
    const publisher = await publisherReady();
    const generation = await publisher.incr(sessionAccessGenKey(sessionId));
    await publisher.publish(
      sessionChannel(sessionId),
      JSON.stringify({
        type: "access_changed",
        session_id: sessionId,
        generation,
      })
    );
  } catch (error) {
    console.error("[realtime] access_changed publish failed", sessionId, error);
  }
}

export function serializeSessionEvent(
  row: SessionEventRow
): LiveSessionEventPayload["event"] {
  const payload =
    row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : { value: row.payload };

  return {
    id: row.id,
    sessionId: row.sessionId,
    sequenceNumber: row.sequenceNumber,
    eventType: row.eventType,
    actorId: row.actorId,
    actorType: row.actorType,
    payload,
    tokenUsage:
      row.tokenUsage &&
      typeof row.tokenUsage === "object" &&
      !Array.isArray(row.tokenUsage)
        ? (row.tokenUsage as Record<string, unknown>)
        : null,
    costUsd: row.costUsd != null ? String(row.costUsd) : null,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : row.createdAt
          ? String(row.createdAt)
          : null,
  };
}

/**
 * Publish after a successful session_events insert.
 * Failures are logged but do not roll back the write (Postgres is source of truth).
 */
export async function publishSessionEvent(row: SessionEventRow): Promise<void> {
  const message: LiveSessionEventPayload = {
    session_id: row.sessionId,
    event: serializeSessionEvent(row),
  };

  try {
    const publisher = getRedisPublisher();
    if (publisher.status !== "ready") {
      await publisher.connect();
    }
    await publisher.publish(sessionChannel(row.sessionId), JSON.stringify(message));
  } catch (error) {
    console.error("[realtime] publish failed", row.sessionId, error);
  }
}

/**
 * Immediate kick for a removed/leaving member on open SSE tabs.
 * Live subscribers ignore the message unless target_user_id matches them.
 */
export async function publishAccessRevoked(opts: {
  sessionId: string;
  targetUserId: string;
  reason?: string;
  orgName?: string | null;
}): Promise<void> {
  const message = {
    type: "access_revoked" as const,
    session_id: opts.sessionId,
    target_user_id: opts.targetUserId,
    reason: opts.reason ?? "removed_from_org",
    org_name: opts.orgName ?? null,
  };
  try {
    const publisher = getRedisPublisher();
    if (publisher.status !== "ready") {
      await publisher.connect();
    }
    await publisher.publish(
      sessionChannel(opts.sessionId),
      JSON.stringify(message)
    );
  } catch (error) {
    console.error("[realtime] access_revoked publish failed", opts.sessionId, error);
  }
}
