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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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

/** Matches backend normalizeSteps: at least one binding per step. */
function stepHasBinding(step: DraftStep): boolean {
  return Boolean(
    step.agent_id.trim() ||
      step.role.trim() ||
      step.checkpoint_policy_id.trim()
  );
}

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
      setError(pData?.error ?? `Failed to load (${pRes.status})`);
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
        throw new Error(data?.error ?? `Create failed (${res.status})`);
      }
      setName("");
      setSteps([emptyStep(), emptyStep()]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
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
        throw new Error(data?.error ?? `Spin-up failed (${res.status})`);
      }
      window.location.href = `/sessions/${data.session.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Spin-up failed");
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
      setError(data?.error ?? `Delete failed (${res.status})`);
      return;
    }
    await load();
  }

  function agentName(id: string | null | undefined) {
    if (!id) return null;
    const a = agents.find((x) => x.id === id);
    return a ? `${a.name} v${a.version}` : id.slice(0, 8);
  }

  function policyName(id: string | null | undefined) {
    if (!id) return null;
    const p = policies.find((x) => x.id === id);
    return p?.name ?? id.slice(0, 8);
  }

  const stepsBound = steps.length > 0 && steps.every(stepHasBinding);
  const canCreate = Boolean(name.trim()) && stepsBound && !saving;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="patterns">
        <PageHeader
          section="patterns"
          title="Pattern library"
          description="Manually authored scaffolds — spin up a session pre-wired with agent + checkpoint policies."
        />

        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        <Card className="settings-card gap-0 py-0">
          <CardHeader className="space-y-2 px-0 pb-0 pt-0">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-section-label">Author</p>
                <CardTitle className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                  Create pattern
                </CardTitle>
                <CardDescription className="card-prose mt-1.5">
                  Each step needs at least one of agent, role, or checkpoint
                  policy. Label is optional.
                </CardDescription>
              </div>
              <Badge
                variant="secondary"
                className="badge-section rounded-full px-3 py-1 text-sm"
              >
                {steps.length} step{steps.length === 1 ? "" : "s"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="px-0 pb-0 pt-6">
            <form
              onSubmit={onCreate}
              data-testid="pattern-create-form"
              className="space-y-6"
            >
              <div className="space-y-2.5">
                <Label
                  htmlFor="pattern-name"
                  className="form-label"
                >
                  Name
                </Label>
                <Input
                  id="pattern-name"
                  data-testid="pattern-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Research → Draft → Review"
                  className="section-ring-focus h-11 bg-[var(--surface-2)] text-base"
                />
                <p className="form-helper">
                  A short title your team will recognize when spinning up a
                  session.
                </p>
              </div>

              <Separator className="bg-[var(--border)]" />

              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-section-label">Steps</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-[var(--border)] bg-[var(--surface-2)]"
                    onClick={() => setSteps((prev) => [...prev, emptyStep()])}
                  >
                    Add step
                  </Button>
                </div>

                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-[var(--border)] hover:bg-transparent">
                        <TableHead className="w-14 text-[var(--muted-foreground)]">
                          #
                        </TableHead>
                        <TableHead className="min-w-[10rem] text-[var(--muted-foreground)]">
                          Label
                        </TableHead>
                        <TableHead className="min-w-[11rem] text-[var(--muted-foreground)]">
                          Agent
                        </TableHead>
                        <TableHead className="min-w-[8rem] text-[var(--muted-foreground)]">
                          Role
                        </TableHead>
                        <TableHead className="min-w-[11rem] text-[var(--muted-foreground)]">
                          Checkpoint
                        </TableHead>
                        <TableHead className="w-20 text-right text-[var(--muted-foreground)]">
                          {" "}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {steps.map((step, idx) => (
                        <TableRow
                          key={idx}
                          data-testid={`pattern-step-${idx}`}
                          className="border-[var(--border)] hover:bg-[var(--surface-2)]/80"
                        >
                          <TableCell className="align-middle font-mono text-sm text-[var(--muted-foreground)]">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="align-middle">
                            <Input
                              value={step.label}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((s, i) =>
                                    i === idx
                                      ? { ...s, label: e.target.value }
                                      : s
                                  )
                                )
                              }
                              placeholder="Optional"
                              className="h-10 bg-[var(--surface-2)]"
                            />
                          </TableCell>
                          <TableCell className="align-middle">
                            <NativeSelect
                              data-testid={`pattern-step-agent-${idx}`}
                              value={step.agent_id}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((s, i) =>
                                    i === idx
                                      ? { ...s, agent_id: e.target.value }
                                      : s
                                  )
                                )
                              }
                              className="w-full"
                            >
                              <NativeSelectOption value="">
                                None
                              </NativeSelectOption>
                              {agents.map((a) => (
                                <NativeSelectOption key={a.id} value={a.id}>
                                  {a.name} v{a.version}
                                </NativeSelectOption>
                              ))}
                            </NativeSelect>
                          </TableCell>
                          <TableCell className="align-middle">
                            <NativeSelect
                              value={step.role}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((s, i) =>
                                    i === idx
                                      ? { ...s, role: e.target.value }
                                      : s
                                  )
                                )
                              }
                              className="w-full"
                            >
                              <NativeSelectOption value="">
                                None
                              </NativeSelectOption>
                              <NativeSelectOption value="owner">
                                owner
                              </NativeSelectOption>
                              <NativeSelectOption value="pilot">
                                pilot
                              </NativeSelectOption>
                              <NativeSelectOption value="reviewer">
                                reviewer
                              </NativeSelectOption>
                              <NativeSelectOption value="observer">
                                observer
                              </NativeSelectOption>
                            </NativeSelect>
                          </TableCell>
                          <TableCell className="align-middle">
                            <NativeSelect
                              data-testid={`pattern-step-policy-${idx}`}
                              value={step.checkpoint_policy_id}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((s, i) =>
                                    i === idx
                                      ? {
                                          ...s,
                                          checkpoint_policy_id: e.target.value,
                                        }
                                      : s
                                  )
                                )
                              }
                              className="w-full"
                            >
                              <NativeSelectOption value="">
                                None
                              </NativeSelectOption>
                              {policies.map((p) => (
                                <NativeSelectOption key={p.id} value={p.id}>
                                  {p.name}
                                </NativeSelectOption>
                              ))}
                            </NativeSelect>
                          </TableCell>
                          <TableCell className="align-middle text-right">
                            {steps.length > 1 ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-[var(--muted-foreground)] hover:text-[var(--danger)]"
                                onClick={() =>
                                  setSteps((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                              >
                                Remove
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="submit"
                  data-testid="pattern-create-submit"
                  disabled={!canCreate}
                  size="lg"
                  className="btn-section h-11 min-w-[9rem] px-6 text-base font-semibold"
                >
                  {saving ? "Saving…" : "Save pattern"}
                </Button>
                {!stepsBound ? (
                  <p className="form-helper m-0 text-sm text-[var(--muted-foreground)]">
                    Set an agent, role, or policy on every step to enable save.
                  </p>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Library</p>
              <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                Org patterns
              </h2>
            </div>
            {!loading ? (
              <Badge
                variant="secondary"
                className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
              >
                {patterns.length} pattern{patterns.length === 1 ? "" : "s"}
              </Badge>
            ) : null}
          </div>

          {loading ? (
            <p className="card-prose">Loading…</p>
          ) : patterns.length === 0 ? (
            <Card className="settings-card border-dashed py-12 text-center">
              <p
                className="card-prose"
                data-testid="patterns-empty"
              >
                No patterns yet — create one above.
              </p>
            </Card>
          ) : (
            <ul className="space-y-4" data-testid="patterns-list">
              {patterns.map((p) => (
                <li key={p.id} data-testid={`pattern-row-${p.id}`}>
                  <Card className="settings-card section-card-hover gap-0 py-0 transition-colors">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-3">
                        <div>
                          <h3 className="text-lg font-semibold text-[var(--foreground)]">
                            {p.name}
                          </h3>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {p.createdFromSessionId ? (
                              <Badge className="rounded-full border border-[var(--accent-cream-border)] bg-[var(--accent-cream)] text-[var(--accent-cream-fg)]">
                                Extracted playbook
                              </Badge>
                            ) : (
                              <Badge
                                variant="secondary"
                                className="rounded-full bg-[var(--surface-2)] text-[var(--muted-foreground)]"
                              >
                                Manually authored
                              </Badge>
                            )}
                            <Badge
                              variant="secondary"
                              className="badge-section rounded-full"
                            >
                              {(p.steps ?? []).length} step
                              {(p.steps ?? []).length === 1 ? "" : "s"}
                            </Badge>
                          </div>
                        </div>

                        <div className="overflow-hidden rounded-lg border border-[var(--border)]">
                          <Table>
                            <TableHeader>
                              <TableRow className="border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]">
                                <TableHead className="w-12 text-[var(--muted-foreground)]">
                                  #
                                </TableHead>
                                <TableHead className="text-[var(--muted-foreground)]">
                                  Label
                                </TableHead>
                                <TableHead className="text-[var(--muted-foreground)]">
                                  Agent / role
                                </TableHead>
                                <TableHead className="text-[var(--muted-foreground)]">
                                  Checkpoint
                                </TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {(p.steps ?? []).map((s, i) => (
                                <TableRow
                                  key={i}
                                  className="border-[var(--border)]"
                                >
                                  <TableCell className="font-mono text-[var(--muted-foreground)]">
                                    {i + 1}
                                  </TableCell>
                                  <TableCell className="font-medium text-[var(--foreground)]">
                                    {s.label?.trim() || "—"}
                                  </TableCell>
                                  <TableCell className="text-[var(--muted-foreground)]">
                                    {s.agent_id
                                      ? `agent ${agentName(s.agent_id)}`
                                      : s.role
                                        ? `role ${s.role}`
                                        : "scaffold"}
                                  </TableCell>
                                  <TableCell className="text-[var(--muted-foreground)]">
                                    {s.checkpoint_policy_id
                                      ? policyName(s.checkpoint_policy_id)
                                      : "No checkpoint"}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button
                          type="button"
                          data-testid={`pattern-spin-up-${p.id}`}
                          disabled={spinningId === p.id}
                          onClick={() => void spinUp(p.id)}
                          className="btn-section font-semibold"
                        >
                          {spinningId === p.id ? "Starting…" : "New session"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="border-[var(--danger-border)] text-[#ffb4b2] hover:bg-[var(--danger-bg)]"
                          onClick={() => void removePattern(p.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
