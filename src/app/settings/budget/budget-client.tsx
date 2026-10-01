"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { CircleCheck, Eye, Lock, RefreshCw, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type BudgetStatus = {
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

const CARD =
  "overflow-hidden rounded-[var(--radius-card)] border bg-[var(--card)]";

const RULES: Array<{
  icon: LucideIcon;
  tone: string;
  title: string;
  body: string;
}> = [
  {
    icon: Eye,
    tone: "text-[var(--accent)]",
    title: "Alert threshold",
    body: "When spend reaches your alert threshold, an alert shows here and the meter turns orange. Nothing is blocked.",
  },
  {
    icon: Lock,
    tone: "text-[var(--danger)]",
    title: "Soft-lock at 100%",
    body: "Once spend reaches the monthly limit, new sessions and messages are blocked until the limit is raised or a new month starts.",
  },
  {
    icon: CircleCheck,
    tone: "text-[var(--success)]",
    title: "Live sessions continue",
    body: "Sessions already in progress are never interrupted by a budget lock.",
  },
];

function fmtUsd(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export default function BudgetClient() {
  const [budget, setBudget] = useState<BudgetStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [limitInput, setLimitInput] = useState("1.00");
  const [thresholdInput, setThresholdInput] = useState("80");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/org/budget");
    const data = (await res.json().catch(() => null)) as {
      budget?: BudgetStatus;
      error?: string;
    } | null;
    if (!res.ok || !data?.budget) {
      setError(data?.error ?? `Couldn't load budget (error ${res.status}).`);
      setLoading(false);
      return;
    }
    setBudget(data.budget);
    if (data.budget.monthlyLimitUsd != null) {
      setLimitInput(String(data.budget.monthlyLimitUsd));
    }
    if (data.budget.alertThresholdPct != null) {
      setThresholdInput(String(data.budget.alertThresholdPct));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const onWs = () => void load();
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
  }, [load]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/org/budget", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          monthly_limit_usd: Number(limitInput),
          alert_threshold_pct: Number(thresholdInput),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        budget?: BudgetStatus;
        error?: string;
      } | null;
      if (!res.ok || !data?.budget) {
        throw new Error(
          data?.error ?? `Couldn't save budget (error ${res.status}).`
        );
      }
      setBudget(data.budget);
      setNotice(
        `Budget saved · ${data.budget.alertActive ? "alert on" : "no alert"} · ${
          data.budget.softLocked ? "soft-locked" : "not soft-locked"
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save budget.");
    } finally {
      setSaving(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    setError(null);
    setNotice(null);
    try {
      if (!budget?.hasLimit) {
        throw new Error("Save a monthly limit first, then run a spend check.");
      }
      const res = await fetch("/api/org/budget", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        budget?: BudgetStatus;
        error?: string;
      } | null;
      if (!res.ok || !data?.budget) {
        throw new Error(
          data?.error ?? `Couldn't run spend check (error ${res.status}).`
        );
      }
      setBudget(data.budget);
      const pct =
        data.budget.spendPctOfLimit != null
          ? `${data.budget.spendPctOfLimit.toFixed(1)}%`
          : "—";
      setNotice(
        `Spend check complete · $${data.budget.spendUsdFormatted} (${pct} of limit) · ${
          data.budget.alertActive ? "alert active" : "no alert"
        } · ${data.budget.softLocked ? "soft-locked" : "not soft-locked"}`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't run spend check."
      );
    } finally {
      setRefreshing(false);
    }
  }

  const pct =
    budget?.spendPctOfLimit != null
      ? Math.min(100, Math.max(0, budget.spendPctOfLimit))
      : 0;

  const meterTone = budget?.softLocked
    ? "locked"
    : budget?.alertActive
      ? "alert"
      : "ok";

  const limitNum = Number(limitInput);
  const thresholdNum = Number(thresholdInput);
  const alertAtUsd =
    limitNum > 0 && thresholdNum >= 1 && thresholdNum <= 100
      ? (limitNum * thresholdNum) / 100
      : null;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="budget">
        <PageHeader
          section="budget"
          title="Budget & cost"
          description="Track this month's spend against your limit. When spend reaches the limit, new sessions and messages are paused; sessions already running keep going."
        />

        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p
            data-testid="budget-check-notice"
            className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--foreground)]"
          >
            {notice}
          </p>
        ) : null}

        {loading || !budget ? (
          <div className="settings-grid" aria-busy="true">
            <div className="app-card h-96 animate-pulse" />
            <div className="app-card h-80 animate-pulse" />
          </div>
        ) : (
          <div className="settings-grid">
            <section
              data-testid="budget-dashboard"
              className={cn(
                CARD,
                budget.softLocked
                  ? "border-[var(--danger-border)]"
                  : budget.alertActive
                    ? "border-[var(--warn-border)]"
                    : "border-[var(--border-subtle)]"
              )}
            >
              <div className="px-6 pt-6 pb-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-section-label">This month</p>
                    <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                      Since{" "}
                      {new Date(budget.monthStart).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        timeZone: "UTC",
                      })}{" "}
                      (UTC)
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="run-spend-check"
                    onClick={() => void onRefresh()}
                    disabled={refreshing}
                    title="Recalculate this month's spend and refresh alert and soft-lock status."
                    className="h-9 gap-1.5 rounded-[var(--radius)] border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                  >
                    <RefreshCw
                      className={cn("size-3.5", refreshing && "animate-spin")}
                      aria-hidden
                    />
                    {refreshing ? "Checking…" : "Run spend check"}
                  </Button>
                </div>

                <p
                  data-testid="budget-spend"
                  className="mt-6 flex flex-wrap items-baseline gap-x-2.5 gap-y-1"
                >
                  <span className="budget-value">
                    ${budget.spendUsdFormatted}
                  </span>
                  <span className="text-lg font-medium text-[var(--text-tertiary)]">
                    /{" "}
                    {budget.monthlyLimitUsd != null
                      ? `$${budget.monthlyLimitUsd.toFixed(2)}`
                      : "no limit"}
                  </span>
                </p>

                {budget.hasLimit ? (
                  <div className="mt-6 space-y-2.5">
                    <div
                      className="budget-meter"
                      data-tone={meterTone}
                      role="meter"
                      aria-label="Spend vs monthly limit"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Number(pct.toFixed(1))}
                    >
                      <div
                        className="budget-meter-fill"
                        data-testid="budget-progress"
                        style={{
                          width: pct === 0 ? 0 : `max(0.625rem, ${pct}%)`,
                        }}
                      />
                      {budget.alertThresholdPct != null ? (
                        <span
                          className="budget-meter-tick"
                          style={{ left: `${budget.alertThresholdPct}%` }}
                          aria-hidden
                        />
                      ) : null}
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-[var(--muted-foreground)] tabular-nums">
                      <span>
                        <span className="font-medium text-[var(--foreground)]">
                          {budget.spendPctOfLimit?.toFixed(1)}%
                        </span>{" "}
                        of limit used
                      </span>
                      {budget.alertThresholdPct != null ? (
                        <span>Alert at {budget.alertThresholdPct}%</span>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="mt-6 space-y-2.5">
                    <div className="budget-meter-empty" aria-hidden />
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Set a monthly limit to track spend against it. Alerts and
                      soft-lock turn on once a limit is saved.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-6 py-4">
                <p className="text-section-label">Status</p>
                <div className="flex flex-wrap gap-2">
                  {budget.alertActive ? (
                    <span
                      data-testid="budget-alert"
                      className="meta-pill meta-pill-attention"
                    >
                      <span className="meta-pill-dot" aria-hidden />
                      Alert active
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "meta-pill",
                        budget.hasLimit && "meta-pill-success"
                      )}
                    >
                      <span className="meta-pill-dot" aria-hidden />
                      No alert
                    </span>
                  )}
                  {budget.softLocked ? (
                    <span
                      data-testid="budget-soft-lock"
                      className="meta-pill meta-pill-danger"
                    >
                      <span className="meta-pill-dot" aria-hidden />
                      Soft-locked
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "meta-pill",
                        budget.hasLimit && "meta-pill-success"
                      )}
                    >
                      <span className="meta-pill-dot" aria-hidden />
                      Not soft-locked
                    </span>
                  )}
                </div>
              </div>

              <div className="border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-5">
                <p className="text-section-label">How enforcement works</p>
                <ol className="mt-4 space-y-4">
                  {RULES.map((rule, i) => (
                    <li key={rule.title} className="relative flex gap-3.5">
                      {i < RULES.length - 1 ? (
                        <span
                          aria-hidden
                          className="absolute top-9 bottom-[-1rem] left-4 w-px bg-[var(--border)]"
                        />
                      ) : null}
                      <span
                        aria-hidden
                        className="relative flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--card)]"
                      >
                        <rule.icon
                          className={cn("size-4", rule.tone)}
                          strokeWidth={1.9}
                        />
                      </span>
                      <div className="min-w-0 pt-1">
                        <p className="text-[13px] font-semibold text-[var(--foreground)]">
                          {rule.title}
                        </p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                          {rule.body}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </section>

            <section className={cn(CARD, "border-[var(--border-subtle)]")}>
              <div className="px-6 pt-6 pb-5">
                <p className="text-section-label">Configure</p>
                <h2 className="app-card-title mt-1.5">Set monthly limit</h2>
                <p className="app-card-description">
                  Soft-lock applies when spend reaches the limit. The alert
                  fires at the threshold you choose.
                </p>
              </div>
              <form onSubmit={onSave}>
                <div className="space-y-5 border-t border-[var(--border-subtle)] px-6 py-5">
                  <div className="space-y-1.5">
                    <Label htmlFor="monthly-limit" className="form-label text-sm">
                      Monthly limit
                    </Label>
                    <InputGroup>
                      <InputGroupAddon className="pl-3">$</InputGroupAddon>
                      <InputGroupInput
                        id="monthly-limit"
                        type="number"
                        step="0.000001"
                        min="0.000001"
                        value={limitInput}
                        onChange={(e) => setLimitInput(e.target.value)}
                        placeholder="50.00"
                        className="text-sm tabular-nums"
                        required
                      />
                      <InputGroupAddon align="inline-end" className="pr-3 text-xs">
                        USD
                      </InputGroupAddon>
                    </InputGroup>
                    <p className="text-xs leading-relaxed text-[var(--text-tertiary)]">
                      Total org spend allowed this calendar month (UTC) before
                      new work is soft-locked.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="alert-threshold"
                      className="form-label text-sm"
                    >
                      Alert threshold
                    </Label>
                    <InputGroup className="max-w-[10rem]">
                      <InputGroupInput
                        id="alert-threshold"
                        type="number"
                        min={1}
                        max={100}
                        value={thresholdInput}
                        onChange={(e) => setThresholdInput(e.target.value)}
                        placeholder="80"
                        className="pl-3 text-sm tabular-nums"
                        required
                      />
                      <InputGroupAddon align="inline-end" className="pr-3">
                        %
                      </InputGroupAddon>
                    </InputGroup>
                    <p className="text-xs leading-relaxed text-[var(--text-tertiary)]">
                      Alert when spend reaches this share of the limit (1–100).
                      {alertAtUsd != null ? (
                        <>
                          {" "}
                          That&apos;s{" "}
                          <span className="font-medium text-[var(--muted-foreground)] tabular-nums">
                            {fmtUsd(alertAtUsd)}
                          </span>{" "}
                          at the limit above.
                        </>
                      ) : null}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
                  <Button
                    type="submit"
                    disabled={saving}
                    className="h-9 min-w-[8.5rem] rounded-[var(--radius)] bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--mp-accent-hover)] disabled:opacity-80"
                  >
                    {saving ? "Saving…" : "Save budget"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-[var(--radius)] border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                    onClick={() => void load()}
                    disabled={loading || saving}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
