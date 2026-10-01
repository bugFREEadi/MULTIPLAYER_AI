"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  FileText,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  Workflow,
} from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type PatternStep = {
  agent_id?: string | null;
  role?: string | null;
  checkpoint_policy_id?: string | null;
  label?: string | null;
};

type Pattern = {
  id: string;
  name: string;
  steps: PatternStep[];
  createdFromSessionId: string | null;
  isPublic: boolean;
  createdAt: string | null;
};

type AgentOpt = { id: string; name: string; version: string; status: string };
type PolicyOpt = { id: string; name: string; active: boolean };

type DraftStep = {
  label: string;
  agent_id: string;
  role: string;
  checkpoint_policy_id: string;
};

const emptyStep = (): DraftStep => ({
  label: "",
  agent_id: "",
  role: "",
  checkpoint_policy_id: "",
});

const ROLE_OPTIONS = [
  { value: "owner", label: "Owner" },
  { value: "pilot", label: "Pilot" },
  { value: "reviewer", label: "Reviewer" },
  { value: "observer", label: "Observer" },
];

function roleLabel(role: string): string {
  return ROLE_OPTIONS.find((r) => r.value === role)?.label ?? role;
}

/** Base UI Select can't use "" as an item value; map it to a sentinel. */
const NONE = "__none__";

/** Matches backend normalizeSteps: at least one binding per step. */
function stepHasBinding(step: DraftStep): boolean {
  return Boolean(
    step.agent_id.trim() ||
      step.role.trim() ||
      step.checkpoint_policy_id.trim()
  );
}

function StepSelect({
  value,
  onChange,
  options,
  ariaLabel,
  testId,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  ariaLabel: string;
  testId?: string;
}) {
  const items = [{ value: NONE, label: "None" }, ...options];
  return (
    <Select
      items={items}
      value={value || NONE}
      onValueChange={(next) =>
        onChange(!next || next === NONE ? "" : String(next))
      }
    >
      <SelectTrigger
        data-testid={testId}
        aria-label={ariaLabel}
        className={cn(
          "h-9 w-full min-w-0 text-[13px]",
          !value && "text-[var(--text-tertiary)]"
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-[13px]">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const headRowClass =
  "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]";
const headCellClass =
  "h-9 px-3 text-xs font-medium text-[var(--muted-foreground)]";

export default function PatternsClient() {
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [agents, setAgents] = useState<AgentOpt[]>([]);
  const [policies, setPolicies] = useState<PolicyOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<DraftStep[]>([
    emptyStep(),
    emptyStep(),
  ]);
  const [saving, setSaving] = useState(false);
  const [spinningId, setSpinningId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [pRes, aRes, polRes] = await Promise.all([
      fetch("/api/org/patterns"),
      fetch("/api/org/agents"),
      fetch("/api/org/checkpoint-policies"),
    ]);
    const pData = (await pRes.json().catch(() => null)) as {
      patterns?: Pattern[];
      error?: string;
    } | null;
    if (!pRes.ok) {
      setError(pData?.error ?? `Couldn't load patterns (error ${pRes.status}).`);
      setLoading(false);
      return;
    }
    setPatterns(pData?.patterns ?? []);

    if (aRes.ok) {
      const aData = (await aRes.json()) as {
        agents?: Array<{ agent: AgentOpt }>;
      };
      setAgents(
        (aData.agents ?? [])
          .map((r) => r.agent)
          .filter((a) => a.status === "active")
      );
    }
    if (polRes.ok) {
      const polData = (await polRes.json()) as { policies?: PolicyOpt[] };
      setPolicies((polData.policies ?? []).filter((p) => p.active));
    }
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
    if (!name.trim() || steps.length === 0 || !steps.every(stepHasBinding)) {
      setError(
        "Each step needs an agent, role, and/or checkpoint policy before saving."
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const bodySteps = steps.map((s) => ({
        label: s.label.trim() || null,
        agent_id: s.agent_id || null,
        role: s.role || null,
        checkpoint_policy_id: s.checkpoint_policy_id || null,
      }));
      const res = await fetch("/api/org/patterns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), steps: bodySteps }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          data?.error ?? `Couldn't save pattern (error ${res.status}).`
        );
      }
      setName("");
      setSteps([emptyStep(), emptyStep()]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save pattern.");
    } finally {
      setSaving(false);
    }
  }

  async function spinUp(patternId: string) {
    setSpinningId(patternId);
    setError(null);
    try {
      const res = await fetch(`/api/org/patterns/${patternId}/spin-up`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        session?: { id: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.session?.id) {
        throw new Error(
          data?.error ??
            `Couldn't start a session from this pattern (error ${res.status}).`
        );
      }
      window.location.href = `/sessions/${data.session.id}`;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't start a session from this pattern."
      );
      setSpinningId(null);
    }
  }

  async function removePattern(patternId: string) {
    setError(null);
    const res = await fetch(`/api/org/patterns/${patternId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(data?.error ?? `Couldn't delete pattern (error ${res.status}).`);
      return;
    }
    await load();
  }

  function agentName(id: string | null | undefined) {
    if (!id) return null;
    const a = agents.find((x) => x.id === id);
    return a ? `${a.name} v${a.version}` : "Inactive agent";
  }

  function policyName(id: string | null | undefined) {
    if (!id) return null;
    const p = policies.find((x) => x.id === id);
    return p?.name ?? "Inactive policy";
  }

  function updateStep(idx: number, patch: Partial<DraftStep>) {
    setSteps((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  }

  const stepsBound = steps.length > 0 && steps.every(stepHasBinding);
  const canCreate = Boolean(name.trim()) && stepsBound && !saving;

  const agentOptions = agents.map((a) => ({
    value: a.id,
    label: `${a.name} v${a.version}`,
  }));
  const policyOptions = policies.map((p) => ({ value: p.id, label: p.name }));

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="patterns">
        <PageHeader
          section="patterns"
          title="Pattern library"
          description="Reusable multi-step workflows. Start a session with agents, roles, and checkpoint policies already in place."
        />

        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-6 pb-5">
            <div>
              <p className="text-section-label">Author</p>
              <h2 className="app-card-title mt-1.5">Create pattern</h2>
              <p className="app-card-description">
                Define the steps once, then start sessions from it whenever
                your team needs this workflow.
              </p>
            </div>
            <span className="meta-pill shrink-0" data-testid="pattern-step-count">
              <Layers
                className="size-3.5 text-[var(--text-tertiary)]"
                aria-hidden
              />
              {steps.length} step{steps.length === 1 ? "" : "s"}
            </span>
          </div>

          <form onSubmit={onCreate} data-testid="pattern-create-form">
            <div className="grid gap-x-10 gap-y-3 border-t border-[var(--border-subtle)] px-6 py-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
              <div>
                <h3 className="text-sm font-semibold text-[var(--foreground)]">
                  Details
                </h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-tertiary)]">
                  How this pattern appears in the library.
                </p>
              </div>
              <div className="max-w-xl space-y-2">
                <Label htmlFor="pattern-name" className="form-label text-sm">
                  Name
                </Label>
                <Input
                  id="pattern-name"
                  data-testid="pattern-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Research → Draft → Review"
                  className="section-ring-focus h-10 bg-[var(--surface)] text-sm"
                />
                <p className="text-xs text-[var(--text-tertiary)]">
                  A short title your team will recognize when starting a
                  session.
                </p>
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] px-6 py-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--foreground)]">
                    Steps
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-tertiary)]">
                    Each step needs at least one of agent, role, or checkpoint
                    policy. Label is optional.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 gap-1.5 rounded-[var(--radius)] border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] hover:bg-[var(--surface-hover)]"
                  onClick={() => setSteps((prev) => [...prev, emptyStep()])}
                >
                  <Plus className="size-3.5" aria-hidden />
                  Add step
                </Button>
              </div>

              <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)]">
                <Table>
                  <TableHeader>
                    <TableRow className={headRowClass}>
                      <TableHead className={cn(headCellClass, "w-14 pl-4")}>
                        #
                      </TableHead>
                      <TableHead className={cn(headCellClass, "min-w-[11rem]")}>
                        Label
                      </TableHead>
                      <TableHead className={cn(headCellClass, "min-w-[11rem]")}>
                        Agent
                      </TableHead>
                      <TableHead className={cn(headCellClass, "min-w-[9rem]")}>
                        Role
                      </TableHead>
                      <TableHead className={cn(headCellClass, "min-w-[11rem]")}>
                        Checkpoint
                      </TableHead>
                      <TableHead className={cn(headCellClass, "w-14 pr-4")}>
                        <span className="sr-only">Remove</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {steps.map((step, idx) => (
                      <TableRow
                        key={idx}
                        data-testid={`pattern-step-${idx}`}
                        className="border-[var(--border-subtle)] hover:bg-[color-mix(in_srgb,var(--surface-2)_45%,transparent)]"
                      >
                        <TableCell className="py-2.5 pr-3 pl-4">
                          <span className="inline-flex size-6 items-center justify-center rounded-full bg-[var(--surface-2)] font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                            {idx + 1}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          <Input
                            value={step.label}
                            onChange={(e) =>
                              updateStep(idx, { label: e.target.value })
                            }
                            placeholder="Optional"
                            aria-label={`Step ${idx + 1} label`}
                            className="h-9 bg-[var(--surface)] text-[13px]"
                          />
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          <StepSelect
                            testId={`pattern-step-agent-${idx}`}
                            ariaLabel={`Step ${idx + 1} agent`}
                            value={step.agent_id}
                            options={agentOptions}
                            onChange={(v) => updateStep(idx, { agent_id: v })}
                          />
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          <StepSelect
                            ariaLabel={`Step ${idx + 1} role`}
                            value={step.role}
                            options={ROLE_OPTIONS}
                            onChange={(v) => updateStep(idx, { role: v })}
                          />
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          <StepSelect
                            testId={`pattern-step-policy-${idx}`}
                            ariaLabel={`Step ${idx + 1} checkpoint policy`}
                            value={step.checkpoint_policy_id}
                            options={policyOptions}
                            onChange={(v) =>
                              updateStep(idx, { checkpoint_policy_id: v })
                            }
                          />
                        </TableCell>
                        <TableCell className="py-2.5 pr-4 pl-1 text-right">
                          {steps.length > 1 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove step ${idx + 1}`}
                              title="Remove step"
                              className="size-8 rounded-[var(--radius)] text-[var(--text-tertiary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                              onClick={() =>
                                setSteps((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                            >
                              <Trash2 className="size-4" strokeWidth={1.75} />
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="flex flex-col items-start gap-2 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
              <Button
                type="submit"
                data-testid="pattern-create-submit"
                disabled={!canCreate}
                className={cn(
                  "h-9 min-w-[8.5rem] rounded-[var(--radius)] px-4 text-sm font-semibold disabled:opacity-100",
                  canCreate || saving
                    ? "bg-[var(--accent)] text-white hover:bg-[var(--mp-accent-hover)]"
                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-tertiary)]",
                  saving && "opacity-80"
                )}
              >
                {saving ? "Saving…" : "Save pattern"}
              </Button>
              {!stepsBound ? (
                <p className="text-xs text-[var(--text-tertiary)]">
                  Set an agent, role, or policy on every step to enable save.
                </p>
              ) : null}
            </div>
          </form>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Library</p>
              <h2 className="app-card-title mt-1.5">Org patterns</h2>
            </div>
            {!loading ? (
              <span className="meta-pill">
                {patterns.length} pattern{patterns.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>

          {loading ? (
            <div className="app-card h-40 animate-pulse" aria-busy="true" />
          ) : patterns.length === 0 ? (
            <EmptyState
              icon={Workflow}
              title="No patterns yet"
              description="Create one above to reuse a multi-step workflow across sessions."
              data-testid="patterns-empty"
              className="py-12"
            />
          ) : (
            <ul className="space-y-4" data-testid="patterns-list">
              {patterns.map((p) => (
                <li key={p.id} data-testid={`pattern-row-${p.id}`}>
                  <article className="app-card">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-[var(--foreground)]">
                          {p.name}
                        </h3>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {p.createdFromSessionId ? (
                            <span className="meta-pill meta-pill-live">
                              <Sparkles className="size-3" aria-hidden />
                              Extracted playbook
                            </span>
                          ) : (
                            <span className="meta-pill">
                              <FileText
                                className="size-3 text-[var(--text-tertiary)]"
                                aria-hidden
                              />
                              Manually authored
                            </span>
                          )}
                          <span className="meta-pill">
                            <Layers
                              className="size-3 text-[var(--text-tertiary)]"
                              aria-hidden
                            />
                            {(p.steps ?? []).length} step
                            {(p.steps ?? []).length === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8 rounded-[var(--radius)] border-[var(--danger-border)] bg-[var(--surface)] px-3 text-[13px] text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                          onClick={() => void removePattern(p.id)}
                        >
                          Delete
                        </Button>
                        <Button
                          type="button"
                          data-testid={`pattern-spin-up-${p.id}`}
                          disabled={spinningId === p.id}
                          onClick={() => void spinUp(p.id)}
                          className="btn-section h-8 gap-1.5 rounded-[var(--radius)] px-3 text-[13px] font-semibold"
                        >
                          {spinningId === p.id ? "Starting…" : "New session"}
                          {spinningId === p.id ? null : (
                            <ArrowUpRight className="size-3.5" aria-hidden />
                          )}
                        </Button>
                      </div>
                    </div>

                    <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)]">
                      <Table>
                        <TableHeader>
                          <TableRow className={headRowClass}>
                            <TableHead className={cn(headCellClass, "w-14 pl-4")}>
                              #
                            </TableHead>
                            <TableHead className={headCellClass}>Label</TableHead>
                            <TableHead className={headCellClass}>
                              Agent / role
                            </TableHead>
                            <TableHead className={headCellClass}>
                              Checkpoint
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(p.steps ?? []).map((s, i) => (
                            <TableRow
                              key={i}
                              className="border-[var(--border-subtle)] hover:bg-transparent"
                            >
                              <TableCell className="py-2.5 pr-3 pl-4 font-mono text-xs text-[var(--text-tertiary)]">
                                {i + 1}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 font-medium text-[var(--foreground)]">
                                {s.label?.trim() || "—"}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-[var(--muted-foreground)]">
                                {s.agent_id
                                  ? agentName(s.agent_id)
                                  : s.role
                                    ? `${roleLabel(s.role)} (role)`
                                    : "—"}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-[var(--muted-foreground)]">
                                {s.checkpoint_policy_id
                                  ? policyName(s.checkpoint_policy_id)
                                  : "No checkpoint"}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
