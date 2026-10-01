"use client";

import { FormEvent, useCallback, useEffect, useState, type ReactNode } from "react";
import { Bot, Plus, Wrench } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type AgentMetrics = {
  agentId: string;
  runCount: number;
  successCount: number;
  failureCount: number;
  escalatedCount: number;
  failRate: number;
  avgDurationMs: number | null;
  avgCostUsd: number;
  lastUsedAt: string | null;
};

type AgentRow = {
  id: string;
  name: string;
  version: string;
  modelProvider: string;
  modelId: string;
  systemPrompt: string | null;
  ownerId: string | null;
  status: string;
  createdAt: string | null;
};

type FleetItem = {
  agent: AgentRow;
  metrics: AgentMetrics;
  owner: { id: string; name: string | null; email: string | null } | null;
};

type ToolPermission = "allowed" | "restricted" | "requires_checkpoint";

type PublicTool = {
  id: string;
  toolName: string;
  permission: ToolPermission;
  agentPermissions: Array<{
    agentId: string;
    permission: ToolPermission;
  }>;
};

const PROVIDER_OPTIONS = [
  { value: "anthropic", label: "Anthropic" },
  { value: "openai", label: "OpenAI" },
  { value: "google", label: "Google" },
  { value: "custom", label: "Custom" },
];

const PERMISSION_OPTIONS: Array<{ value: ToolPermission; label: string }> = [
  { value: "allowed", label: "Allowed" },
  { value: "restricted", label: "Restricted" },
  { value: "requires_checkpoint", label: "Requires checkpoint" },
];

function providerLabel(value: string): string {
  return PROVIDER_OPTIONS.find((p) => p.value === value)?.label ?? value;
}

function permissionLabel(value: ToolPermission): string {
  return PERMISSION_OPTIONS.find((p) => p.value === value)?.label ?? value;
}

function fmtDuration(ms: number | null) {
  if (ms == null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function fmtCost(n: number) {
  return `$${n.toFixed(6)}`;
}

function fmtPct(n: number) {
  return `${(n * 100).toFixed(0)}%`;
}

function fmtLastUsed(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function FormBand({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-x-10 gap-y-3 border-t border-[var(--border-subtle)] px-6 py-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <div>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          {title}
        </h3>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-tertiary)]">
          {description}
        </p>
      </div>
      <div className="max-w-2xl">{children}</div>
    </div>
  );
}

function Metric({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 px-4 py-3", className)}>
      <dt className="text-[11px] font-medium text-[var(--text-tertiary)]">
        {label}
      </dt>
      <dd className="mt-1 truncate font-mono text-[15px] font-semibold tabular-nums text-[var(--foreground)]">
        {value}
      </dd>
    </div>
  );
}

export default function AgentsClient() {
  const [items, setItems] = useState<FleetItem[]>([]);
  const [tools, setTools] = useState<PublicTool[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [version, setVersion] = useState("1.0.0");
  const [modelProvider, setModelProvider] = useState("anthropic");
  const [modelId, setModelId] = useState("claude-sonnet-5");
  const [systemPrompt, setSystemPrompt] = useState("");

  const load = useCallback(async () => {
    setError(null);
    const [agentsRes, toolsRes] = await Promise.all([
      fetch("/api/org/agents"),
      fetch("/api/org/tools"),
    ]);
    const agentsData = (await agentsRes.json().catch(() => null)) as {
      agents?: FleetItem[];
      error?: string;
    } | null;
    const toolsData = (await toolsRes.json().catch(() => null)) as {
      tools?: PublicTool[];
    } | null;

    if (!agentsRes.ok) {
      setError(
        agentsData?.error ?? `Couldn't load agents (error ${agentsRes.status}).`
      );
      setLoading(false);
      return;
    }
    setItems(agentsData?.agents ?? []);
    setTools(toolsData?.tools ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const onWs = () => void load();
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/org/agents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          version,
          model_provider: modelProvider,
          model_id: modelId,
          system_prompt: systemPrompt || null,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          data?.error ?? `Couldn't create agent (error ${res.status}).`
        );
      }
      setName("");
      setSystemPrompt("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create agent.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(agentId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/org/agents/${agentId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          data?.error ?? `Couldn't deactivate agent (error ${res.status}).`
        );
      }
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't deactivate agent."
      );
    } finally {
      setBusy(false);
    }
  }

  async function setAgentToolPermission(
    tool: PublicTool,
    agentId: string,
    permission: PublicTool["permission"]
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/org/tools/${tool.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ permission, agent_id: agentId }),
      });
      const data = (await res.json().catch(() => null)) as {
        tools?: PublicTool[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          data?.error ?? `Couldn't update tool access (error ${res.status}).`
        );
      }
      setTools(data?.tools ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't update tool access."
      );
    } finally {
      setBusy(false);
    }
  }

  const activeCount = items.filter((i) => i.agent.status === "active").length;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="agents">
        <PageHeader
          section="agents"
          title="Agent Fleet"
          description="Register the agents your team works with, track how they perform, and control which tools each one can use."
        />

        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="px-6 pt-6 pb-5">
            <p className="text-section-label">Register</p>
            <h2 className="app-card-title mt-1.5">Register agent</h2>
            <p className="app-card-description">
              Add a model-backed agent to the org fleet. Metrics populate as
              runs complete.
            </p>
          </div>

          <form onSubmit={onCreate}>
            <FormBand
              title="Identity"
              description="How this agent is named across sessions and analytics."
            >
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
                <div className="space-y-1.5">
                  <Label htmlFor="agent-name" className="form-label text-sm">
                    Name
                  </Label>
                  <Input
                    id="agent-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="section-ring-focus h-9 bg-[var(--surface)] text-sm"
                    placeholder="Ops Copilot"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="agent-version" className="form-label text-sm">
                    Version
                  </Label>
                  <Input
                    id="agent-version"
                    required
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="section-ring-focus h-9 bg-[var(--surface)] font-mono text-sm"
                  />
                </div>
              </div>
            </FormBand>

            <FormBand
              title="Model"
              description="The provider and model this agent runs on."
            >
              <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="agent-provider"
                    className="form-label text-sm"
                  >
                    Provider
                  </Label>
                  <Select
                    items={PROVIDER_OPTIONS}
                    value={modelProvider}
                    onValueChange={(v) => {
                      if (v) setModelProvider(String(v));
                    }}
                  >
                    <SelectTrigger
                      id="agent-provider"
                      className="h-9 w-full text-sm"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="start" alignItemWithTrigger={false}>
                      {PROVIDER_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="agent-model" className="form-label text-sm">
                    Model ID
                  </Label>
                  <Input
                    id="agent-model"
                    required
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    className="section-ring-focus h-9 bg-[var(--surface)] font-mono text-sm"
                  />
                </div>
              </div>
            </FormBand>

            <FormBand
              title="Behavior"
              description="Optional standing instructions for this agent."
            >
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <Label htmlFor="system-prompt" className="form-label text-sm">
                    System prompt
                  </Label>
                  <span className="text-xs text-[var(--text-tertiary)]">
                    Optional
                  </span>
                </div>
                <Textarea
                  id="system-prompt"
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  rows={4}
                  className="section-ring-focus min-h-24 bg-[var(--surface)] text-sm leading-relaxed"
                  placeholder="Optional instructions for this agent…"
                />
                <p className="text-xs text-[var(--text-tertiary)]">
                  Used whenever this agent is attached to a session.
                </p>
              </div>
            </FormBand>

            <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
              <Button
                type="submit"
                disabled={busy}
                className="h-9 min-w-[8.5rem] gap-1.5 rounded-[var(--radius)] bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--mp-accent-hover)] disabled:opacity-80"
              >
                {busy ? null : <Plus className="size-4" aria-hidden />}
                {busy ? "Saving…" : "Create agent"}
              </Button>
            </div>
          </form>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Fleet</p>
              <h2 className="app-card-title mt-1.5">Registered agents</h2>
            </div>
            {!loading ? (
              <div className="flex gap-2">
                {items.length > 0 ? (
                  <span className="meta-pill meta-pill-live">
                    <span className="meta-pill-dot" aria-hidden />
                    {activeCount} active
                  </span>
                ) : null}
                <span className="meta-pill">
                  {items.length} agent{items.length === 1 ? "" : "s"}
                </span>
              </div>
            ) : null}
          </div>

          {loading ? (
            <div className="app-card h-40 animate-pulse" aria-busy="true" />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Bot}
              title="No agents yet"
              description="Register an agent above to track runs, cost, and tool permissions here."
              className="py-12"
            />
          ) : (
            <ul className="space-y-3">
              {items.map(({ agent, metrics, owner }) => {
                const github = tools.find((t) => t.toolName === "github");
                const agentGithubPerm =
                  github?.agentPermissions.find((p) => p.agentId === agent.id)
                    ?.permission ?? null;
                const active = agent.status === "active";
                const outcomes =
                  metrics.successCount +
                  metrics.failureCount +
                  metrics.escalatedCount;
                return (
                  <li key={agent.id} data-testid={`fleet-agent-${agent.id}`}>
                    <article
                      className={cn(
                        "overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)]",
                        active
                          ? "bg-[var(--card)]"
                          : "bg-[color-mix(in_srgb,var(--card)_60%,var(--surface-2))]"
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5">
                        <div className="flex min-w-0 items-start gap-3.5">
                          <span
                            className={cn(
                              "inline-flex size-10 shrink-0 items-center justify-center rounded-full",
                              active
                                ? "bg-[var(--mp-ink)] text-[var(--mp-cream)]"
                                : "bg-[var(--surface-2)] text-[var(--text-tertiary)]"
                            )}
                            aria-hidden
                          >
                            <Bot className="size-[18px]" strokeWidth={1.75} />
                          </span>
                          <div className="min-w-0">
                            <h3 className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-[var(--foreground)]">
                              <span className="truncate">{agent.name}</span>
                              <span className="font-mono text-xs font-normal text-[var(--text-tertiary)]">
                                v{agent.version}
                              </span>
                            </h3>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  "meta-pill",
                                  active && "meta-pill-live"
                                )}
                              >
                                <span className="meta-pill-dot" aria-hidden />
                                {active ? "Active" : "Inactive"}
                              </span>
                              <span className="meta-pill">
                                {providerLabel(agent.modelProvider)}
                                <span className="text-[var(--border)]">/</span>
                                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                                  {agent.modelId}
                                </span>
                              </span>
                              <span className="text-xs text-[var(--text-tertiary)]">
                                Owner{" "}
                                <span className="text-[var(--muted-foreground)]">
                                  {owner?.name || owner?.email || "—"}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                        {active ? (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void deactivate(agent.id)}
                            className="h-8 rounded-[var(--radius)] border-[var(--danger-border)] bg-[var(--surface)] px-3 text-[13px] text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                          >
                            Deactivate
                          </Button>
                        ) : null}
                      </div>

                      <dl className="mx-5 mt-4 grid grid-cols-2 divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] sm:grid-cols-5 sm:divide-x">
                        <Metric label="Runs" value={metrics.runCount} />
                        <Metric
                          label="Fail rate"
                          value={
                            <span
                              className={cn(
                                metrics.runCount > 0 &&
                                  metrics.failRate >= 0.2 &&
                                  "text-[var(--danger)]"
                              )}
                            >
                              {fmtPct(metrics.failRate)}
                            </span>
                          }
                        />
                        <Metric
                          label="Avg duration"
                          value={fmtDuration(metrics.avgDurationMs)}
                        />
                        <Metric
                          label="Avg cost"
                          value={fmtCost(metrics.avgCostUsd)}
                        />
                        <Metric
                          label="Last used"
                          value={
                            <span className="font-sans text-[13px] font-medium">
                              {fmtLastUsed(metrics.lastUsedAt)}
                            </span>
                          }
                          className="col-span-2 sm:col-span-1"
                        />
                      </dl>

                      <div className="mx-5 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <div
                          className="flex h-1.5 w-full max-w-[12rem] overflow-hidden rounded-full bg-[var(--surface-2)]"
                          aria-hidden
                        >
                          {outcomes > 0 ? (
                            <>
                              <span
                                className="bg-[var(--mp-ink)]"
                                style={{
                                  width: `${(metrics.successCount / outcomes) * 100}%`,
                                }}
                              />
                              <span
                                className="bg-[var(--danger)]"
                                style={{
                                  width: `${(metrics.failureCount / outcomes) * 100}%`,
                                }}
                              />
                              <span
                                className="bg-[var(--accent)]"
                                style={{
                                  width: `${(metrics.escalatedCount / outcomes) * 100}%`,
                                }}
                              />
                            </>
                          ) : null}
                        </div>
                        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted-foreground)] tabular-nums">
                          {(
                            [
                              ["succeeded", metrics.successCount, "bg-[var(--mp-ink)]"],
                              ["failed", metrics.failureCount, "bg-[var(--danger)]"],
                              ["escalated", metrics.escalatedCount, "bg-[var(--accent)]"],
                            ] as const
                          ).map(([label, count, dot]) => (
                            <li key={label} className="inline-flex items-center gap-1.5">
                              <span
                                className={cn("size-1.5 rounded-full", dot)}
                                aria-hidden
                              />
                              <span className="font-medium text-[var(--foreground)]">
                                {count}
                              </span>
                              {label}
                            </li>
                          ))}
                        </ul>
                      </div>

                      {github ? (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_35%,transparent)] px-5 py-3">
                          <div className="flex items-center gap-2 text-[13px]">
                            <Wrench
                              className="size-4 text-[var(--text-tertiary)]"
                              aria-hidden
                            />
                            <span className="font-medium text-[var(--foreground)]">
                              GitHub access
                            </span>
                            <span className="text-xs text-[var(--text-tertiary)]">
                              Org default: {permissionLabel(github.permission)}
                              {agentGithubPerm ? " · overridden" : ""}
                            </span>
                          </div>
                          <SegmentedControl
                            size="sm"
                            aria-label={`GitHub access for ${agent.name}`}
                            options={PERMISSION_OPTIONS}
                            value={agentGithubPerm}
                            disabled={busy || !active}
                            onValueChange={(value) =>
                              void setAgentToolPermission(
                                github,
                                agent.id,
                                value
                              )
                            }
                          />
                        </div>
                      ) : (
                        <div className="h-5" />
                      )}
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
