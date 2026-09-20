"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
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
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Analytics = {
  period: { since: string; until: string; days: number };
  sessionVolume: {
    total: number;
    byDay: Array<{ day: string; count: number }>;
  };
  checkpoints: {
    approved: number;
    rejected: number;
    total: number;
    approvalRate: number | null;
    byPolicy: Array<{
      policyId: string | null;
      policyName: string | null;
      approved: number;
      rejected: number;
      total: number;
      approvalRate: number | null;
    }>;
  };
  interventions: { takeControlCount: number };
  costs: {
    totalUsd: number;
    perSession: Array<{
      sessionId: string;
      title: string | null;
      costUsd: number;
      createdAt: string | null;
    }>;
    perAgent: Array<{
      agentId: string;
      name: string;
      version: string;
      runCount: number;
      avgCostUsd: number;
      failRate: number;
    }>;
  };
};

function pct(rate: number | null): string {
  if (rate == null) return "—";
  return `${(rate * 100).toFixed(0)}%`;
}

function usd(n: number): string {
  if (n > 0 && n < 0.01) return `$${n.toFixed(6)}`;
  return `$${n.toFixed(4)}`;
}

function VolumeBars({
  points,
}: {
  points: Array<{ day: string; count: number }>;
}) {
  const recent = points.slice(-14);
  const hasData = recent.some((p) => p.count > 0);
  const max = Math.max(1, ...recent.map((p) => p.count));

  if (recent.length === 0 || !hasData) {
    return (
      <div
        className="mt-5 flex h-32 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 text-center"
        data-testid="session-volume-chart"
      >
        <p className="text-sm font-medium text-[var(--foreground)]">
          No session volume yet
        </p>
        <p className="form-helper mt-1">
          Bars appear here as sessions are created in this window.
        </p>
      </div>
    );
  }

  return (
    <div
      className="mt-5 flex h-32 items-end gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 pb-2 pt-4"
      data-testid="session-volume-chart"
    >
      {recent.map((p) => (
        <div key={p.day} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <div className="flex h-full w-full items-end">
            <div
              className="section-fill w-full min-h-[3px] rounded-t-md opacity-90"
              style={{ height: `${Math.max(4, (p.count / max) * 100)}%` }}
              title={`${p.day}: ${p.count}`}
            />
          </div>
          <span className="truncate text-[10px] text-[var(--muted-foreground)]">
            {p.day.slice(5)}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function AnalyticsClient() {
  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/org/analytics?days=${days}`);
    const data = (await res.json().catch(() => null)) as {
      analytics?: Analytics;
      error?: string;
    } | null;
    if (!res.ok || !data?.analytics) {
      setError(data?.error ?? `Failed to load (${res.status})`);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setAnalytics(data.analytics);
    setLoading(false);
    setRefreshing(false);
  }, [days]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="analytics">
        <PageHeader
          section="analytics"
          title="Session intelligence"
          description="Aggregations over sessions, checkpoints, take-control, and cost — no new tables."
          actions={
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-medium text-[var(--muted-foreground)]">
                <span>Window</span>
                <NativeSelect
                  data-testid="analytics-days"
                  size="sm"
                  value={String(days)}
                  onChange={(e) => setDays(Number(e.target.value))}
                  className="w-[8rem]"
                >
                  <NativeSelectOption value="7">7 days</NativeSelectOption>
                  <NativeSelectOption value="30">30 days</NativeSelectOption>
                  <NativeSelectOption value="90">90 days</NativeSelectOption>
                </NativeSelect>
              </label>
              <Button
                type="button"
                data-testid="analytics-refresh"
                disabled={refreshing || loading}
                variant="outline"
                onClick={() => {
                  setRefreshing(true);
                  void load();
                }}
                className="border-[var(--border)] bg-[var(--surface-2)]"
              >
                {refreshing ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          }
        />

        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        {loading || !analytics ? (
          <p className="card-prose">Loading analytics…</p>
        ) : (
          <div className="space-y-6" data-testid="analytics-dashboard">
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="settings-card gap-0 py-0 lg:col-span-2">
                <CardHeader className="space-y-1 px-0 pb-0 pt-0">
                  <p className="text-section-label">Volume</p>
                  <CardTitle className="text-lg font-semibold text-[var(--foreground)]">
                    Session volume
                  </CardTitle>
                  <CardDescription className="card-prose mt-1">
                    Sessions created in last {analytics.period.days} days
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-0 pb-0 pt-4">
                  <p
                    className="stat-value"
                    data-testid="analytics-session-total"
                  >
                    {analytics.sessionVolume.total}
                  </p>
                  <VolumeBars points={analytics.sessionVolume.byDay} />
                </CardContent>
              </Card>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
                <Card className="settings-card gap-0 py-0">
                  <p className="text-section-label">Interventions</p>
                  <p className="mt-2 text-lg font-semibold text-[var(--foreground)]">
                    Intervention frequency
                  </p>
                  <p
                    className="stat-value mt-3"
                    data-testid="analytics-take-control"
                  >
                    {analytics.interventions.takeControlCount}
                  </p>
                  <p className="form-helper mt-1">
                    Take-control events (Step 9) in window
                  </p>
                </Card>

                <Card className="settings-card gap-0 py-0">
                  <p className="text-section-label">Spend</p>
                  <p className="mt-2 text-lg font-semibold text-[var(--foreground)]">
                    Cost
                  </p>
                  <p
                    className="stat-value mt-3"
                    data-testid="analytics-cost-total"
                  >
                    {usd(analytics.costs.totalUsd)}
                  </p>
                  <p className="form-helper mt-1">Event cost_usd in window</p>
                </Card>
              </div>
            </div>

            <Card className="settings-card gap-0 py-0">
              <CardHeader className="space-y-1 px-0 pb-0 pt-0">
                <p className="text-section-label">Governance</p>
                <CardTitle className="text-lg font-semibold text-[var(--foreground)]">
                  Checkpoint approval rate
                </CardTitle>
              </CardHeader>
              <CardContent className="px-0 pb-0 pt-4">
                <div className="flex flex-wrap items-end gap-6">
                  <div>
                    <p
                      className="stat-value"
                      data-testid="analytics-approval-rate"
                    >
                      {pct(analytics.checkpoints.approvalRate)}
                    </p>
                    <p className="form-helper mt-1">
                      {analytics.checkpoints.approved} approved ·{" "}
                      {analytics.checkpoints.rejected} rejected
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge className="badge-section rounded-full">
                      {analytics.checkpoints.total} total
                    </Badge>
                  </div>
                </div>

                {analytics.checkpoints.byPolicy.length > 0 ? (
                  <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border)]">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]">
                          <TableHead className="text-[var(--muted-foreground)]">
                            Policy
                          </TableHead>
                          <TableHead className="text-[var(--muted-foreground)]">
                            Approved
                          </TableHead>
                          <TableHead className="text-[var(--muted-foreground)]">
                            Rejected
                          </TableHead>
                          <TableHead className="text-[var(--muted-foreground)]">
                            Rate
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody data-testid="analytics-checkpoint-policies">
                        {analytics.checkpoints.byPolicy.map((row) => (
                          <TableRow
                            key={row.policyId ?? "none"}
                            className="border-[var(--border)]"
                          >
                            <TableCell className="font-medium text-[var(--foreground)]">
                              {row.policyName ?? "Unknown policy"}
                            </TableCell>
                            <TableCell className="tabular-nums text-[var(--muted-foreground)]">
                              {row.approved}
                            </TableCell>
                            <TableCell className="tabular-nums text-[var(--muted-foreground)]">
                              {row.rejected}
                            </TableCell>
                            <TableCell className="tabular-nums text-[var(--foreground)]">
                              {pct(row.approvalRate)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="settings-empty mt-5 py-10">
                    <p className="text-base font-medium text-[var(--foreground)]">
                      No checkpoint resolutions in this window.
                    </p>
                    <p className="mt-1 text-meta">
                      Policy-level approval rates will show once checkpoints are
                      resolved.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="settings-card gap-0 py-0">
              <CardHeader className="space-y-1 px-0 pb-0 pt-0">
                <p className="text-section-label">Cost detail</p>
                <CardTitle className="text-lg font-semibold text-[var(--foreground)]">
                  Breakdown
                </CardTitle>
                <CardDescription className="card-prose mt-1">
                  Per-agent metrics and recent session spend in this window.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6 px-0 pb-0 pt-5">
                <div>
                  <p className="text-section-label">
                    Per agent (Step 17 metrics)
                  </p>
                  {analytics.costs.perAgent.length === 0 ? (
                    <div className="settings-empty mt-3 py-8">
                      <p className="text-base font-medium text-[var(--foreground)]">
                        No agents yet.
                      </p>
                      <p className="mt-1 text-meta">
                        Register agents in Agent Fleet to see run cost metrics
                        here.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-3 overflow-hidden rounded-xl border border-[var(--border)]">
                      <Table>
                        <TableHeader>
                          <TableRow className="border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]">
                            <TableHead className="text-[var(--muted-foreground)]">
                              Agent
                            </TableHead>
                            <TableHead className="text-[var(--muted-foreground)]">
                              Runs
                            </TableHead>
                            <TableHead className="text-[var(--muted-foreground)]">
                              Avg cost
                            </TableHead>
                            <TableHead className="text-[var(--muted-foreground)]">
                              Fail rate
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody data-testid="analytics-agent-costs">
                          {analytics.costs.perAgent.map((a) => (
                            <TableRow
                              key={a.agentId}
                              className="border-[var(--border)]"
                            >
                              <TableCell className="font-medium text-[var(--foreground)]">
                                {a.name} v{a.version}
                              </TableCell>
                              <TableCell className="tabular-nums text-[var(--muted-foreground)]">
                                {a.runCount}
                              </TableCell>
                              <TableCell className="tabular-nums text-[var(--muted-foreground)]">
                                {usd(a.avgCostUsd)}
                              </TableCell>
                              <TableCell className="tabular-nums text-[var(--foreground)]">
                                {pct(a.failRate)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>

                <Separator className="bg-[var(--border)]" />

                <div>
                  <p className="text-section-label">
                    Per session (window spend)
                  </p>
                  {analytics.costs.perSession.length === 0 ? (
                    <div className="settings-empty mt-3 py-8">
                      <p className="text-base font-medium text-[var(--foreground)]">
                        No sessions.
                      </p>
                      <p className="mt-1 text-meta">
                        Session-level spend will list here once events accrue
                        cost.
                      </p>
                    </div>
                  ) : (
                    <ul
                      className="mt-3 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                      data-testid="analytics-session-costs"
                    >
                      {analytics.costs.perSession.slice(0, 20).map((s) => (
                        <li
                          key={s.sessionId}
                          className="flex justify-between gap-3 border-b border-[var(--border)] py-2.5 last:border-0"
                        >
                          <Link
                            href={`/sessions/${s.sessionId}`}
                            className="section-link truncate text-sm font-medium underline-offset-2 hover:underline"
                          >
                            {s.title?.trim() || s.sessionId.slice(0, 8)}
                          </Link>
                          <span className="shrink-0 font-mono text-sm tabular-nums text-[var(--muted-foreground)]">
                            {usd(s.costUsd)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </main>
  );
}
