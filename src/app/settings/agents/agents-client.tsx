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
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";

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

type PublicTool = {
  id: string;
  toolName: string;
  permission: "allowed" | "restricted" | "requires_checkpoint";
  agentPermissions: Array<{
    agentId: string;
    permission: "allowed" | "restricted" | "requires_checkpoint";
  }>;
};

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
      setError(agentsData?.error ?? `Failed to load (${agentsRes.status})`);
      setLoading(false);
      return;
    }
    setItems(agentsData?.agents ?? []);
    setTools(toolsData?.tools ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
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
        throw new Error(data?.error ?? `Create failed (${res.status})`);
      }
      setName("");
      setSystemPrompt("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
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
        throw new Error(data?.error ?? `Deactivate failed (${res.status})`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deactivate failed");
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
          data?.error ?? `Permission update failed (${res.status})`
        );
      }
      setTools(data?.tools ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permission update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="agents">
        <PageHeader
          section="agents"
          title="Agent Fleet"
          description="Registry, run metrics, and per-agent tool permissions."
        />

        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        <Card className="settings-card gap-0 py-0">
          <CardHeader className="space-y-2 px-0 pb-0 pt-0">
            <p className="text-section-label">Register</p>
            <CardTitle className="text-xl font-semibold text-[var(--foreground)]">
              Register agent
            </CardTitle>
            <CardDescription className="card-prose">
              Add a model-backed agent to the org fleet. Metrics populate as
              runs complete.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-6">
            <form onSubmit={onCreate} className="space-y-6">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2.5">
                  <Label className="form-label">
                    Name
                  </Label>
                  <Input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="section-ring-focus h-11 bg-[var(--surface-2)] text-base"
                    placeholder="Ops Copilot"
                  />
                </div>
                <div className="space-y-2.5">
                  <Label className="form-label">
                    Version
                  </Label>
                  <Input
                    required
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="section-ring-focus h-11 bg-[var(--surface-2)] text-base"
                  />
                </div>
                <div className="space-y-2.5">
                  <Label className="form-label">
                    Provider
                  </Label>
                  <NativeSelect
                    size="lg"
                    value={modelProvider}
                    onChange={(e) => setModelProvider(e.target.value)}
                  >
                    <NativeSelectOption value="anthropic">
                      anthropic
                    </NativeSelectOption>
                    <NativeSelectOption value="openai">openai</NativeSelectOption>
                    <NativeSelectOption value="google">google</NativeSelectOption>
                    <NativeSelectOption value="custom">custom</NativeSelectOption>
                  </NativeSelect>
                </div>
                <div className="space-y-2.5">
                  <Label className="form-label">
                    Model id
                  </Label>
                  <Input
                    required
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    className="section-ring-focus h-11 bg-[var(--surface-2)] text-base"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <Label
                  htmlFor="system-prompt"
                  className="form-label"
                >
                  System prompt (optional)
                </Label>
                <textarea
                  id="system-prompt"
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  rows={4}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-base text-[var(--foreground)] outline-none placeholder:text-[var(--text-tertiary)] section-ring-focus"
                  placeholder="Optional instructions for this agent…"
                />
                <p className="form-helper">
                  Stored with the agent record; used when the runtime attaches
                  this agent to a session.
                </p>
              </div>

              <Separator className="bg-[var(--border)]" />

              <Button
                type="submit"
                disabled={busy}
                size="lg"
                className="h-11 min-w-[9rem] btn-section px-6 text-base font-semibold"
              >
                {busy ? "Saving…" : "Create agent"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Fleet</p>
              <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                Registered agents
              </h2>
            </div>
            {!loading ? (
              <Badge
                variant="secondary"
                className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
              >
                {items.length} agent{items.length === 1 ? "" : "s"}
              </Badge>
            ) : null}
          </div>

          {loading ? (
            <p className="card-prose">
              Loading fleet…
            </p>
          ) : items.length === 0 ? (
            <div className="settings-empty">
              <p className="text-lg font-semibold text-[var(--foreground)]">
                No agents yet.
              </p>
              <p className="card-prose mx-auto mt-2 max-w-md">
                Register an agent above to track runs, cost, and tool
                permissions in the fleet list.
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map(({ agent, metrics, owner }) => {
                const github = tools.find((t) => t.toolName === "github");
                const agentGithubPerm =
                  github?.agentPermissions.find((p) => p.agentId === agent.id)
                    ?.permission ?? null;
                return (
                  <li key={agent.id} data-testid={`fleet-agent-${agent.id}`}>
                    <Card className="settings-card section-card-hover gap-0 py-0 transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-2">
                          <h3 className="text-lg font-semibold text-[var(--foreground)]">
                            {agent.name}{" "}
                            <span className="font-normal text-[var(--muted-foreground)]">
                              v{agent.version}
                            </span>
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            <Badge
                              variant="secondary"
                              className="rounded-full bg-[var(--surface-2)] text-[var(--muted-foreground)]"
                            >
                              {agent.modelProvider}/{agent.modelId}
                            </Badge>
                            <Badge
                              className={
                                agent.status === "active"
                                  ? "badge-section rounded-full"
                                  : "rounded-full bg-[var(--surface-2)] text-[var(--muted-foreground)]"
                              }
                            >
                              {agent.status}
                            </Badge>
                          </div>
                          <p className="form-helper">
                            Owner:{" "}
                            {owner?.name || owner?.email || owner?.id || "—"}
                          </p>
                        </div>
                        {agent.status === "active" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => void deactivate(agent.id)}
                            className="border-[var(--danger-border)] text-[#ffb4b2] hover:bg-[var(--danger-bg)]"
                          >
                            Deactivate
                          </Button>
                        ) : null}
                      </div>

                      <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm sm:grid-cols-4">
                        <div>
                          <dt className="text-meta">Runs</dt>
                          <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--foreground)]">
                            {metrics.runCount}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-meta">Fail rate</dt>
                          <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--foreground)]">
                            {fmtPct(metrics.failRate)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-meta">Avg duration</dt>
                          <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--foreground)]">
                            {fmtDuration(metrics.avgDurationMs)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-meta">Avg cost</dt>
                          <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--foreground)]">
                            {fmtCost(metrics.avgCostUsd)}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-meta">Last used</dt>
                          <dd className="mt-1 text-[var(--foreground)]">
                            {metrics.lastUsedAt
                              ? new Date(metrics.lastUsedAt).toLocaleString()
                              : "—"}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-meta">
                            Outcomes (ok / fail / escalated)
                          </dt>
                          <dd className="mt-1 font-mono tabular-nums text-[var(--foreground)]">
                            {metrics.successCount} / {metrics.failureCount} /{" "}
                            {metrics.escalatedCount}
                          </dd>
                        </div>
                      </dl>

                      {github ? (
                        <div className="mt-5 border-t border-[var(--border)] pt-4">
                          <p className="form-helper mb-3">
                            GitHub tool for this agent (org default:{" "}
                            {github.permission}
                            {agentGithubPerm
                              ? `; override: ${agentGithubPerm}`
                              : "; no override"}
                            )
                          </p>
                          <div className="settings-tabs">
                            {(
                              [
                                "allowed",
                                "restricted",
                                "requires_checkpoint",
                              ] as const
                            ).map((perm) => (
                              <button
                                key={perm}
                                type="button"
                                disabled={busy || agent.status !== "active"}
                                onClick={() =>
                                  void setAgentToolPermission(
                                    github,
                                    agent.id,
                                    perm
                                  )
                                }
                                data-active={agentGithubPerm === perm}
                                aria-pressed={agentGithubPerm === perm}
                                className="settings-tab disabled:opacity-50"
                              >
                                {perm}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </Card>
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
