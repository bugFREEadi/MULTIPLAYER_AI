import { and, eq, gte, lte, max, sum } from "drizzle-orm";
import { db } from "@/db";
import { budgetLimits, sessionEvents, sessions } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";

export type BudgetLimitRow = typeof budgetLimits.$inferSelect;

function startOfUtcMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function parseUsd(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Sum cost_usd for a single session.
 * While status is completed, the sum stops at the session_completed event
 * so later reads (memory, handoff) do not move the meter. Reopen clears
 * that cap by returning status to active.
 */
export async function getSessionCostTotal(sessionId: string): Promise<{
  sessionId: string;
  costUsd: number;
  costUsdFormatted: string;
}> {
  const [session] = await db
    .select({ status: sessions.status })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  let ceiling: number | null = null;
  if (session?.status === "completed") {
    const [marker] = await db
      .select({ maxSeq: max(sessionEvents.sequenceNumber) })
      .from(sessionEvents)
      .where(
        and(
          eq(sessionEvents.sessionId, sessionId),
          eq(sessionEvents.eventType, "session_completed")
        )
      );
    if (marker?.maxSeq != null) ceiling = Number(marker.maxSeq);
  }

  const filters = [eq(sessionEvents.sessionId, sessionId)];
  if (ceiling != null) {
    filters.push(lte(sessionEvents.sequenceNumber, ceiling));
  }

  const [row] = await db
    .select({
      total: sum(sessionEvents.costUsd),
    })
    .from(sessionEvents)
    .where(and(...filters));

  const costUsd = parseUsd(row?.total);
  return {
    sessionId,
    costUsd,
    costUsdFormatted: costUsd.toFixed(6),
  };
}

/** Org spend across all sessions in the current UTC calendar month. */
export async function getOrgMonthlySpend(orgId: string, now = new Date()) {
  const monthStart = startOfUtcMonth(now);
  const [row] = await db
    .select({
      total: sum(sessionEvents.costUsd),
    })
    .from(sessionEvents)
    .innerJoin(sessions, eq(sessionEvents.sessionId, sessions.id))
    .where(
      and(
        eq(sessions.orgId, orgId),
        gte(sessionEvents.createdAt, monthStart)
      )
    );

  const spendUsd = parseUsd(row?.total);
  return {
    orgId,
    monthStart: monthStart.toISOString(),
    spendUsd,
    spendUsdFormatted: spendUsd.toFixed(6),
  };
}

export async function getBudgetLimit(orgId: string): Promise<BudgetLimitRow | null> {
  const [row] = await db
    .select()
    .from(budgetLimits)
    .where(eq(budgetLimits.orgId, orgId))
    .limit(1);
  return row ?? null;
}

export async function upsertBudgetLimit(input: {
  orgId: string;
  monthlyLimitUsd: string | number;
  alertThresholdPct?: number;
}): Promise<BudgetLimitRow> {
  const monthly = Number(input.monthlyLimitUsd);
  if (!Number.isFinite(monthly) || monthly <= 0) {
    throw new AuthError("monthly_limit_usd must be a positive number", 400);
  }
  const threshold =
    input.alertThresholdPct == null ? 80 : Number(input.alertThresholdPct);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100) {
    throw new AuthError(
      "alert_threshold_pct must be an integer from 1 to 100",
      400
    );
  }

  const [row] = await db
    .insert(budgetLimits)
    .values({
      orgId: input.orgId,
      monthlyLimitUsd: monthly.toFixed(6),
      alertThresholdPct: threshold,
      softLocked: false,
      alertActive: false,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: budgetLimits.orgId,
      set: {
        monthlyLimitUsd: monthly.toFixed(6),
        alertThresholdPct: threshold,
        // Re-evaluate immediately after limit change.
        softLocked: false,
        alertActive: false,
        updatedAt: new Date(),
      },
    })
    .returning();

  // Apply current spend against the new limit right away.
  return evaluateOrgBudget(input.orgId);
}

export type OrgBudgetStatus = {
  orgId: string;
  monthStart: string;
  spendUsd: number;
  spendUsdFormatted: string;
  monthlyLimitUsd: number | null;
  alertThresholdPct: number | null;
  spendPctOfLimit: number | null;
  alertActive: boolean;
  softLocked: boolean;
  hasLimit: boolean;
};

export async function getOrgBudgetStatus(orgId: string): Promise<OrgBudgetStatus> {
  const [{ spendUsd, monthStart }, limit] = await Promise.all([
    getOrgMonthlySpend(orgId),
    getBudgetLimit(orgId),
  ]);

  if (!limit) {
    return {
      orgId,
      monthStart,
      spendUsd,
      spendUsdFormatted: spendUsd.toFixed(6),
      monthlyLimitUsd: null,
      alertThresholdPct: null,
      spendPctOfLimit: null,
      alertActive: false,
      softLocked: false,
      hasLimit: false,
    };
  }

  const monthlyLimitUsd = parseUsd(limit.monthlyLimitUsd);
  const spendPctOfLimit =
    monthlyLimitUsd > 0 ? (spendUsd / monthlyLimitUsd) * 100 : 0;

  // Dashboard shows job-maintained flags (updated by evaluateOrgBudget /
  // POST Run spend check / Save). Live spend% is still computed for the meter.
  return {
    orgId,
    monthStart,
    spendUsd,
    spendUsdFormatted: spendUsd.toFixed(6),
    monthlyLimitUsd,
    alertThresholdPct: limit.alertThresholdPct,
    spendPctOfLimit,
    alertActive: Boolean(limit.alertActive),
    softLocked: Boolean(limit.softLocked),
    hasLimit: true,
  };
}

/**
 * Persist soft_locked / alert_active from live spend. Used by the cron job,
 * POST Run spend check, and after budget upserts. Does not interrupt
 * in-progress sessions.
 */
export async function evaluateOrgBudget(orgId: string): Promise<BudgetLimitRow> {
  const limit = await getBudgetLimit(orgId);
  if (!limit) {
    throw new AuthError("No budget limit configured for this org", 404);
  }

  const { spendUsd, spendUsdFormatted } = await getOrgMonthlySpend(orgId);
  const monthlyLimitUsd = parseUsd(limit.monthlyLimitUsd);
  const spendPctOfLimit =
    monthlyLimitUsd > 0 ? (spendUsd / monthlyLimitUsd) * 100 : 0;
  const softLocked = spendUsd >= monthlyLimitUsd;
  const alertActive =
    softLocked || spendPctOfLimit >= limit.alertThresholdPct;

  const [updated] = await db
    .update(budgetLimits)
    .set({
      softLocked,
      alertActive,
      updatedAt: new Date(),
    })
    .where(eq(budgetLimits.orgId, orgId))
    .returning();

  if (alertActive) {
    console.warn(
      "[budget alert]",
      orgId,
      `spend=${spendUsdFormatted}`,
      `limit=${monthlyLimitUsd}`,
      `pct=${spendPctOfLimit.toFixed(1)}`,
      softLocked ? "SOFT_LOCKED" : "ALERT"
    );
  }

  return updated;
}

export async function evaluateAllOrgBudgets(): Promise<{
  checked: number;
  alerted: number;
  softLocked: number;
}> {
  const rows = await db.select({ orgId: budgetLimits.orgId }).from(budgetLimits);
  let alerted = 0;
  let softLocked = 0;

  for (const row of rows) {
    const updated = await evaluateOrgBudget(row.orgId);
    if (updated.alertActive) alerted += 1;
    if (updated.softLocked) softLocked += 1;
  }

  return { checked: rows.length, alerted, softLocked };
}

/**
 * Soft-lock: block NEW sessions / turn-producing messages only.
 * Uses live monthly spend (not stale dashboard flags) so enforcement does not
 * wait on the cron / Run spend check. Existing sessions stay alive.
 */
export async function assertOrgBudgetAllowsNewWork(orgId: string | null) {
  if (!orgId) return;
  const limit = await getBudgetLimit(orgId);
  if (!limit) return;

  const { spendUsd, spendUsdFormatted } = await getOrgMonthlySpend(orgId);
  const monthlyLimitUsd = parseUsd(limit.monthlyLimitUsd);
  if (spendUsd < monthlyLimitUsd) return;

  const limitLabel =
    monthlyLimitUsd < 0.01
      ? monthlyLimitUsd.toFixed(6)
      : monthlyLimitUsd.toFixed(2);
  throw new AuthError(
    `Organization monthly budget of $${limitLabel} has been reached (spent $${spendUsdFormatted}). New sessions and messages are soft-locked until next month or the limit is raised.`,
    402
  );
}
