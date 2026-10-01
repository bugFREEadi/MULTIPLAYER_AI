"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Bot,
  CalendarDays,
  ChartColumn,
  CircleDollarSign,
  Hand,
  MessagesSquare,
  RefreshCw,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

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

const WINDOW_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

function pct(rate: number | null): string {
  if (rate == null) return "—";
  return `${(rate * 100).toFixed(0)}%`;
}

function usd(n: number): string {
  if (n > 0 && n < 0.01) return `$${n.toFixed(6)}`;
  return `$${n.toFixed(4)}`;
}

function formatDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Round the y-axis top up so a single small value doesn't fill the plot. */
function scaleMaxFor(peak: number): number {
  if (peak <= 4) return Math.max(2, peak);
  const pow = 10 ** Math.floor(Math.log10(peak));
  for (const step of [1, 2, 5, 10]) {
    if (step * pow >= peak) return step * pow;
  }
  return peak;
}

/** Plot height grows with the peak count instead of a fixed tall box. */
function plotHeightFor(peak: number): string {
  if (peak <= 2) return "h-28";
  if (peak <= 5) return "h-36";
  if (peak <= 10) return "h-44";
  return "h-52";
}

function MetricCard({
  icon: Icon,
  label,
  value,
  caption,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  caption: string;
  testId: string;
}) {
  return (
    <section className="app-card flex flex-col">
      <div className="flex items-center gap-2.5">
        <span className="metric-icon" aria-hidden>
          <Icon className="size-4" strokeWidth={1.75} />
        </span>
        <p className="text-[13px] font-medium text-[var(--muted-foreground)]">
          {label}
        </p>
      </div>
      <p className="metric-value mt-6" data-testid={testId}>
        {value}
      </p>
      <p className="mt-2 text-[13px] leading-snug text-[var(--text-tertiary)]">
        {caption}
      </p>
    </section>
  );
}

function VolumeChart({
  points,
}: {
  points: Array<{ day: string; count: number }>;
}) {
  const peak = Math.max(0, ...points.map((p) => p.count));
  const hasData = peak > 0;
  const scaleMax = scaleMaxFor(peak);
  const mid = scaleMax / 2;
  const gap = points.length > 60 ? 2 : points.length > 20 ? 4 : 10;
  const midIndex = Math.floor((points.length - 1) / 2);

  return (
    <div data-testid="session-volume-chart">
      <div className="flex gap-3">
        <div
          className={cn(
            "relative w-6 shrink-0 font-mono text-[10px] text-[var(--text-tertiary)]",
            plotHeightFor(peak)
          )}
          aria-hidden
        >
          <span className="absolute top-0 right-0 -translate-y-1/2">
            {hasData ? scaleMax : ""}
          </span>
          {hasData && Number.isInteger(mid) ? (
            <span className="absolute top-1/2 right-0 -translate-y-1/2">
              {mid}
            </span>
          ) : null}
          <span className="absolute bottom-0 right-0 translate-y-1/2">0</span>
        </div>

        <div className={cn("relative min-w-0 flex-1", plotHeightFor(peak))}>
          <div className="chart-grid" aria-hidden>
            <span className="chart-grid-line top-0" />
            <span className="chart-grid-line top-1/2" />
            <span className="chart-grid-line chart-grid-baseline bottom-0" />
          </div>

          {hasData ? (
            <ol
              className="relative flex h-full items-end"
              style={{ gap: `${gap}px` }}
              aria-label="Sessions per day"
            >
              {points.map((p) => (
                <li
                  key={p.day}
                  title={`${formatDay(p.day)}: ${p.count} session${p.count === 1 ? "" : "s"}`}
                  className="chart-col group"
                >
                  {p.count > 0 ? (
                    <span
                      className="chart-bar"
                      style={{ height: `${Math.max(6, (p.count / scaleMax) * 100)}%` }}
                    />
                  ) : (
                    <span className="chart-bar-zero" />
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <div className="relative flex h-full flex-col items-center justify-center text-center">
              <ChartColumn
                className="size-4 text-[var(--text-tertiary)]"
                strokeWidth={1.75}
                aria-hidden
              />
              <p className="mt-2 text-sm font-semibold text-[var(--foreground)]">
                No session volume yet
              </p>
              <p className="mt-0.5 text-[13px] text-[var(--muted-foreground)]">
                Bars appear here as sessions are created in this window.
              </p>
            </div>
          )}
        </div>
      </div>

      {points.length > 0 ? (
        <div className="mt-2.5 flex justify-between pl-9 font-mono text-[10px] text-[var(--text-tertiary)]">
          <span>{formatDay(points[0].day)}</span>
          {points.length > 2 ? (
            <span>{formatDay(points[midIndex].day)}</span>
          ) : null}
          <span>{formatDay(points[points.length - 1].day)}</span>
        </div>
      ) : null}
    </div>
  );
}

function DataTable({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)]">
      <Table>{children}</Table>
    </div>
  );
}

const headRowClass =
  "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]";
const headCellClass =
  "h-9 text-xs font-medium text-[var(--muted-foreground)]";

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
      setError(
        data?.error ?? `Couldn't load analytics (error ${res.status}). Try Refresh.`
      );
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
    const onWs = () => {
      setLoading(true);
      void load();
    };
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
  }, [load]);

  const volume = analytics?.sessionVolume.byDay ?? [];
  const peak = Math.max(0, ...volume.map((p) => p.count));
  const activeDays = volume.filter((p) => p.count > 0).length;
  const checkpoints = analytics?.checkpoints;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="analytics">
        <PageHeader
          section="analytics"
          title="Session intelligence"
          description="How sessions, checkpoint decisions, take-control interventions, and spend are trending across your workspace."
          actions={
            <div
              className="control-group"
              role="group"
              aria-label="Analytics controls"
            >
              <Select
                items={WINDOW_OPTIONS}
                value={String(days)}
                onValueChange={(value) => {
                  if (value) setDays(Number(value));
                }}
              >
                <SelectTrigger
                  data-testid="analytics-days"
                  aria-label="Window"
                  className="min-w-[9.75rem] gap-2 pl-3"
                >
                  <CalendarDays
                    className="size-3.5 text-[var(--text-tertiary)]"
                    aria-hidden
                  />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end" alignItemWithTrigger={false}>
                  {WINDOW_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                data-testid="analytics-refresh"
                disabled={refreshing || loading}
                variant="outline"
                onClick={() => {
                  setRefreshing(true);
                  void load();
                }}
                className="gap-1.5 px-3"
              >
                <RefreshCw
                  className={cn(
                    "size-3.5 text-[var(--text-tertiary)]",
                    refreshing && "animate-spin"
                  )}
                  aria-hidden
                />
                {refreshing ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          }
        />

        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        {loading || !analytics || !checkpoints ? (
          <div className="space-y-4" aria-busy="true" aria-label="Loading analytics">
            <div className="grid gap-4 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="app-card animate-pulse">
                  <div className="h-8 w-32 rounded-[var(--radius)] bg-[var(--surface-2)]" />
                  <div className="mt-6 h-10 w-24 rounded-[var(--radius)] bg-[var(--surface-2)]" />
                  <div className="mt-3 h-3 w-40 rounded-[var(--radius)] bg-[var(--surface-2)]" />
                </div>
              ))}
            </div>
            <div className="app-card h-56 animate-pulse" />
          </div>
        ) : (
          <div className="space-y-4" data-testid="analytics-dashboard">
            <div className="grid gap-4 md:grid-cols-3">
              <MetricCard
                icon={MessagesSquare}
                label="Session volume"
                value={analytics.sessionVolume.total}
                caption={`Sessions created in the last ${analytics.period.days} days`}
                testId="analytics-session-total"
              />
              <MetricCard
                icon={Hand}
                label="Interventions"
                value={analytics.interventions.takeControlCount}
                caption="Take-control events in window"
                testId="analytics-take-control"
              />
              <MetricCard
                icon={CircleDollarSign}
                label="Spend"
                value={usd(analytics.costs.totalUsd)}
                caption="Event cost (cost_usd) in window"
                testId="analytics-cost-total"
              />
            </div>

            <section className="app-card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-section-label">Volume</p>
                  <h2 className="app-card-title mt-1.5">Sessions per day</h2>
                </div>
                {peak > 0 ? (
                  <dl className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="chart-stat">
                      <dt>Peak</dt>
                      <dd>{peak}/day</dd>
                    </div>
                    <div className="chart-stat">
                      <dt>Active days</dt>
                      <dd>
                        {activeDays} of {volume.length}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>
              <div className="mt-6">
                <VolumeChart points={volume} />
              </div>
              {peak > 0 && activeDays <= 2 ? (
                <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-tertiary)]">
                  Sparse window — the chart fills in as more sessions are
                  created.
                </p>
              ) : null}
            </section>

            <div className="grid items-start gap-4 xl:grid-cols-2">
              <section className="app-card">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-section-label">Governance</p>
                    <h2 className="app-card-title mt-1.5">
                      Checkpoint approval rate
                    </h2>
                  </div>
                  <span className="meta-pill shrink-0">
                    <ShieldCheck
                      className="size-3.5 text-[var(--text-tertiary)]"
                      aria-hidden
                    />
                    {checkpoints.total} total
                  </span>
                </div>

                <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-2">
                  <p
                    className="metric-value metric-value-md"
                    data-testid="analytics-approval-rate"
                  >
                    {pct(checkpoints.approvalRate)}
                  </p>
                  <p className="pb-1 text-[13px] text-[var(--muted-foreground)]">
                    {checkpoints.approved} approved · {checkpoints.rejected}{" "}
                    rejected
                  </p>
                </div>
                {checkpoints.total > 0 ? (
                  <div
                    className="mt-4 flex h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]"
                    aria-hidden
                  >
                    <span
                      className="bg-[var(--accent)]"
                      style={{
                        width: `${(checkpoints.approved / checkpoints.total) * 100}%`,
                      }}
                    />
                  </div>
                ) : null}

                <div className="mt-5">
                  {checkpoints.byPolicy.length > 0 ? (
                    <DataTable>
                      <TableHeader>
                        <TableRow className={headRowClass}>
                          <TableHead className={headCellClass}>Policy</TableHead>
                          <TableHead className={headCellClass}>Approved</TableHead>
                          <TableHead className={headCellClass}>Rejected</TableHead>
                          <TableHead className={headCellClass}>Rate</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody data-testid="analytics-checkpoint-policies">
                        {checkpoints.byPolicy.map((row) => (
                          <TableRow
                            key={row.policyId ?? "none"}
                            className="border-[var(--border-subtle)]"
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
                    </DataTable>
                  ) : (
                    <EmptyState
                      icon={ShieldCheck}
                      title="No checkpoint resolutions in this window."
                      description="Policy-level approval rates will show once checkpoints are resolved."
                    />
                  )}
                </div>
              </section>

              <section className="app-card">
                <div>
                  <p className="text-section-label">Cost detail</p>
                  <h2 className="app-card-title mt-1.5">Breakdown</h2>
                  <p className="app-card-description">
                    Per-agent metrics and recent session spend in this window.
                  </p>
                </div>

                <div className="mt-5">
                  <h3 className="text-[13px] font-medium text-[var(--foreground)]">
                    Per agent
                  </h3>
                  <div className="mt-2.5">
                    {analytics.costs.perAgent.length === 0 ? (
                      <EmptyState
                        icon={Bot}
                        title="No agents yet."
                        description="Register agents in Agent Fleet to see run cost metrics here."
                      />
                    ) : (
                      <DataTable>
                        <TableHeader>
                          <TableRow className={headRowClass}>
                            <TableHead className={headCellClass}>Agent</TableHead>
                            <TableHead className={headCellClass}>Runs</TableHead>
                            <TableHead className={headCellClass}>Avg cost</TableHead>
                            <TableHead className={headCellClass}>Fail rate</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody data-testid="analytics-agent-costs">
                          {analytics.costs.perAgent.map((a) => (
                            <TableRow
                              key={a.agentId}
                              className="border-[var(--border-subtle)]"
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
                      </DataTable>
                    )}
                  </div>
                </div>

                <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
                  <h3 className="text-[13px] font-medium text-[var(--foreground)]">
                    Per session{" "}
                    <span className="font-normal text-[var(--text-tertiary)]">
                      · spend in this window
                    </span>
                  </h3>
                  <div className="mt-2.5">
                    {analytics.costs.perSession.length === 0 ? (
                      <EmptyState
                        icon={MessagesSquare}
                        title="No sessions."
                        description="Spend per session will appear here once sessions start incurring cost."
                      />
                    ) : (
                      <ul
                        className="max-h-56 overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border-subtle)]"
                        data-testid="analytics-session-costs"
                      >
                        {analytics.costs.perSession.slice(0, 20).map((s) => (
                          <li
                            key={s.sessionId}
                            className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3.5 py-2.5 last:border-0"
                          >
                            <Link
                              href={`/sessions/${s.sessionId}`}
                              className="truncate text-sm font-medium text-[var(--foreground)] underline-offset-2 hover:text-[var(--accent)] hover:underline"
                            >
                              {s.title?.trim() || "Untitled session"}
                            </Link>
                            <span className="shrink-0 font-mono text-[13px] tabular-nums text-[var(--muted-foreground)]">
                              {usd(s.costUsd)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
