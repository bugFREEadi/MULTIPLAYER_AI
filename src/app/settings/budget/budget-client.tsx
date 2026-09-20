"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { UsageMeter } from "@/components/ui/usage-meter";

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
      setError(data?.error ?? `Failed to load (${res.status})`);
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
        throw new Error(data?.error ?? `Save failed (${res.status})`);
      }
      setBudget(data.budget);
      setNotice(
        `Budget saved · ${data.budget.alertActive ? "alert on" : "no alert"} · ${
          data.budget.softLocked ? "soft-locked" : "not soft-locked"
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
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
        throw new Error("Save a monthly limit first, then run spend check");
      }
      const res = await fetch("/api/org/budget", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        budget?: BudgetStatus;
        error?: string;
      } | null;
      if (!res.ok || !data?.budget) {
        throw new Error(data?.error ?? `Spend check failed (${res.status})`);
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
      setError(err instanceof Error ? err.message : "Spend check failed");
    } finally {
      setRefreshing(false);
    }
  }

  const pct =
    budget?.spendPctOfLimit != null
      ? Math.min(100, Math.max(0, budget.spendPctOfLimit))
      : 0;

  const meterTone = budget?.softLocked
    ? "red"
    : budget?.alertActive
      ? "cream"
      : "section";

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page" data-section="budget">
        <PageHeader
          section="budget"
          className="mb-8"
          title="Budget & cost"
          description="Org monthly spend vs limit. Soft-lock blocks new sessions and messages when the limit is crossed — in-progress sessions are not killed."
        />

        {error ? (
          <p className="mb-5 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[var(--danger)]">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p
            data-testid="budget-check-notice"
            className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-base text-[var(--foreground)]"
          >
            {notice}
          </p>
        ) : null}

        {loading || !budget ? (
          <p className="card-prose">Loading…</p>
        ) : (
          <div className="settings-grid">
            <Card
              data-testid="budget-dashboard"
              className={`settings-card gap-0 py-0 ${
                budget.alertActive || budget.softLocked
                  ? "settings-card-attention"
                  : ""
              }`}
            >
              <CardHeader className="space-y-4 px-0 pb-0 pt-0">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <CardDescription className="text-section-label">
                      This month
                    </CardDescription>
                    <CardTitle className="stat-value mt-3">
                      ${budget.spendUsdFormatted}
                      {budget.monthlyLimitUsd != null ? (
                        <span className="stat-value-suffix">
                          {" "}
                          / ${budget.monthlyLimitUsd.toFixed(2)}
                        </span>
                      ) : (
                        <span className="stat-value-suffix"> / no limit</span>
                      )}
                    </CardTitle>
                    <p className="form-helper mt-2.5">
                      Month start (UTC): {budget.monthStart.slice(0, 10)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="lg"
                    data-testid="run-spend-check"
                    onClick={() => void onRefresh()}
                    disabled={refreshing}
                    className="btn-section h-11 px-5 text-sm font-semibold"
                  >
                    {refreshing ? "Checking…" : "Run spend check"}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-7 px-0 pb-0 pt-7">
                {budget.hasLimit ? (
                  <div className="space-y-3">
                    <UsageMeter
                      label="Spend vs monthly limit"
                      valueLabel={`${budget.spendPctOfLimit?.toFixed(1)}%`}
                      value={pct}
                      max={100}
                      tone={meterTone}
                    />
                    <p className="form-helper">
                      {budget.spendPctOfLimit?.toFixed(1)}% of limit
                      {budget.alertThresholdPct != null
                        ? ` · alert at ${budget.alertThresholdPct}%`
                        : ""}
                    </p>
                  </div>
                ) : (
                  <p className="card-prose">
                    Save a monthly limit on the right, then run spend check to
                    refresh alert / soft-lock flags.
                  </p>
                )}

                <Separator className="bg-[var(--border)]" />

                <div className="space-y-3.5">
                  <p className="text-section-label">Status</p>
                  <div className="flex flex-wrap gap-2.5">
                    {budget.alertActive ? (
                      <Badge
                        data-testid="budget-alert"
                        className="rounded-full border border-[var(--accent-cream-border)] bg-[var(--accent-cream)] px-3 py-1 text-sm font-semibold text-[var(--accent-cream-fg)]"
                      >
                        Alert active
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
                      >
                        No alert
                      </Badge>
                    )}
                    {budget.softLocked ? (
                      <Badge
                        data-testid="budget-soft-lock"
                        className="rounded-full border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-1 text-sm font-semibold text-[#ffb4b2]"
                      >
                        Soft-locked
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
                      >
                        Not soft-locked
                      </Badge>
                    )}
                  </div>
                  <p className="card-prose max-w-prose">
                    Soft-lock uses the red signal only when spend has reached
                    the limit. Cream marks pending attention (alert threshold).
                    Primary actions use the app pink accent.
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-5">
                  <p className="text-section-label">How enforcement works</p>
                  <ul className="card-prose mt-3.5 list-disc space-y-0 pl-5">
                    <li>
                      Alert threshold → cream badge + progress tint (attention,
                      not blocked).
                    </li>
                    <li>
                      At 100% of limit → soft-lock (red). New sessions/messages
                      blocked; live sessions continue.
                    </li>
                    <li>
                      Save budget and Run spend check use the pink accent;
                      Cancel stays neutral.
                    </li>
                  </ul>
                </div>
              </CardContent>
            </Card>

            <Card className="settings-card gap-0 py-0">
              <CardHeader className="space-y-2 px-0 pb-0 pt-0">
                <p className="text-section-label">Configure</p>
                <CardTitle className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
                  Set monthly limit
                </CardTitle>
                <CardDescription className="card-prose mt-1">
                  Soft-lock triggers when spend reaches the limit. Alert fires
                  at the threshold percentage.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 pb-0 pt-6">
                <form onSubmit={onSave} className="space-y-7">
                  <div className="space-y-2.5">
                    <Label htmlFor="monthly-limit" className="form-label">
                      Monthly limit (USD)
                    </Label>
                    <Input
                      id="monthly-limit"
                      type="number"
                      step="0.000001"
                      min="0.000001"
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      placeholder="e.g. 50.00"
                      className="section-ring-focus h-12 bg-[var(--surface-2)] text-base"
                      required
                    />
                    <p className="form-helper">
                      Total org spend allowed this UTC calendar month before new
                      work is soft-locked.
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    <Label htmlFor="alert-threshold" className="form-label">
                      Alert threshold (%)
                    </Label>
                    <Input
                      id="alert-threshold"
                      type="number"
                      min={1}
                      max={100}
                      value={thresholdInput}
                      onChange={(e) => setThresholdInput(e.target.value)}
                      placeholder="80"
                      className="section-ring-focus h-12 bg-[var(--surface-2)] text-base"
                      required
                    />
                    <p className="form-helper">
                      Show an alert when spend reaches this percent of the
                      monthly limit (1–100).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <Button
                      type="submit"
                      disabled={saving}
                      size="lg"
                      className="btn-section h-12 min-w-[9rem] px-6 text-base font-semibold"
                    >
                      {saving ? "Saving…" : "Save budget"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="h-12 min-w-[7rem] px-6 text-base"
                      onClick={() => void load()}
                      disabled={loading || saving}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </main>
  );
}
