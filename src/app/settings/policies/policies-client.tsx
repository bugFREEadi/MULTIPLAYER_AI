"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  DEFAULT_ENG_OPS_KEYWORDS,
  keywordList,
} from "@/lib/checkpoints-shared";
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

type Policy = {
  id: string;
  name: string;
  triggerType: string;
  triggerConfig: Record<string, unknown>;
  requiredRole: string;
  active: boolean;
};

function formatKeywords(config: Record<string, unknown>): string {
  const list = keywordList(config);
  if (list.length === 0) return "";
  if (list.length <= 4) return list.map((k) => `“${k}”`).join(", ");
  return `${list
    .slice(0, 3)
    .map((k) => `“${k}”`)
    .join(", ")} +${list.length - 3} more`;
}

export default function CheckpointPoliciesClient() {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("Eng/ops risk keywords");
  const [keywords, setKeywords] = useState<string[]>([
    ...DEFAULT_ENG_OPS_KEYWORDS,
  ]);
  const [keywordDraft, setKeywordDraft] = useState("");
  const [requiredRole, setRequiredRole] = useState("owner");
  const [triggerType, setTriggerType] = useState<"keyword" | "manual">(
    "keyword"
  );
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/org/checkpoint-policies");
    const data = (await res.json().catch(() => null)) as {
      policies?: Policy[];
      error?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error ?? `Failed to load (${res.status})`);
      setLoading(false);
      return;
    }
    setPolicies(data?.policies ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function addKeyword() {
    const next = keywordDraft.trim();
    if (!next) return;
    const exists = keywords.some(
      (k) => k.toLowerCase() === next.toLowerCase()
    );
    if (!exists) setKeywords((prev) => [...prev, next]);
    setKeywordDraft("");
  }

  function removeKeyword(index: number) {
    setKeywords((prev) => prev.filter((_, i) => i !== index));
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (triggerType === "keyword" && keywords.length === 0) {
        throw new Error("Add at least one keyword");
      }
      const trigger_config =
        triggerType === "keyword" ? { keywords } : {};
      const res = await fetch("/api/org/checkpoint-policies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          trigger_type: triggerType,
          trigger_config,
          required_role: requiredRole,
          active: true,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Create failed (${res.status})`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(policy: Policy) {
    setError(null);
    const res = await fetch(`/api/org/checkpoint-policies/${policy.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ active: !policy.active }),
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error ?? `Toggle failed (${res.status})`);
      return;
    }
    await load();
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="policies">
        <PageHeader
          section="policies"
          title="Checkpoint policies"
          description="Org rules that pause a session before the agent acts. Keyword and manual triggers."
        />

        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        <Card className="settings-card gap-0 py-0">
          <CardHeader className="space-y-2 px-0 pb-0 pt-0">
            <p className="text-section-label">Author</p>
            <CardTitle className="text-xl font-semibold text-[var(--foreground)]">
              Create policy
            </CardTitle>
            <CardDescription className="card-prose">
              Define when a session should pause and which role can resolve the
              checkpoint.
            </CardDescription>
          </CardHeader>

          <CardContent className="px-0 pb-0 pt-6">
            <form onSubmit={onCreate} className="space-y-6">
              <div className="space-y-2.5">
                <Label
                  htmlFor="policy-name"
                  className="form-label"
                >
                  Name
                </Label>
                <Input
                  id="policy-name"
                  className="section-ring-focus h-11 bg-[var(--surface-2)] text-base"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2.5">
                  <Label className="form-label">
                    Trigger type
                  </Label>
                  <NativeSelect
                    size="lg"
                    value={triggerType}
                    onChange={(e) =>
                      setTriggerType(e.target.value as "keyword" | "manual")
                    }
                  >
                    <NativeSelectOption value="keyword">
                      keyword
                    </NativeSelectOption>
                    <NativeSelectOption value="manual">
                      manual
                    </NativeSelectOption>
                  </NativeSelect>
                </div>
                <div className="space-y-2.5">
                  <Label className="form-label">
                    Required role to resolve
                  </Label>
                  <NativeSelect
                    size="lg"
                    value={requiredRole}
                    onChange={(e) => setRequiredRole(e.target.value)}
                  >
                    <NativeSelectOption value="owner">owner</NativeSelectOption>
                    <NativeSelectOption value="pilot">pilot</NativeSelectOption>
                    <NativeSelectOption value="co_pilot">
                      co_pilot
                    </NativeSelectOption>
                    <NativeSelectOption value="reviewer">
                      reviewer
                    </NativeSelectOption>
                  </NativeSelect>
                </div>
              </div>

              {triggerType === "keyword" ? (
                <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div>
                    <p className="form-label">
                      Keywords
                    </p>
                    <p className="form-helper mt-1">
                      Defaults cover common eng/ops risk phrases. Add or remove
                      chips — saved as{" "}
                      <code className="text-[11px]">trigger_config.keywords</code>
                      .
                    </p>
                  </div>
                  <ul
                    data-testid="keyword-chips"
                    className="flex flex-wrap gap-2"
                  >
                    {keywords.map((kw, i) => (
                      <li key={`${kw}-${i}`}>
                        <Badge
                          variant="secondary"
                          className="gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-sm text-[var(--foreground)]"
                        >
                          {kw}
                          <button
                            type="button"
                            aria-label={`Remove ${kw}`}
                            data-testid={`remove-keyword-${i}`}
                            onClick={() => removeKeyword(i)}
                            className="ml-0.5 text-[var(--muted-foreground)] hover:text-[var(--danger)]"
                          >
                            ×
                          </button>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      data-testid="keyword-draft"
                      className="section-ring-focus h-11 min-w-[12rem] flex-1 bg-[var(--surface-2)] text-base"
                      value={keywordDraft}
                      onChange={(e) => setKeywordDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addKeyword();
                        }
                      }}
                      placeholder="Add custom keyword…"
                    />
                    <Button
                      type="button"
                      data-testid="add-keyword"
                      variant="outline"
                      size="lg"
                      onClick={addKeyword}
                      disabled={!keywordDraft.trim()}
                      className="h-11 border-[var(--border)] bg-[var(--surface-2)]"
                    >
                      Add
                    </Button>
                  </div>
                </div>
              ) : null}

              <Separator className="bg-[var(--border)]" />

              <Button
                type="submit"
                disabled={saving}
                size="lg"
                className="h-11 min-w-[9rem] btn-section px-6 text-base font-semibold"
              >
                {saving ? "Saving…" : "Create"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Library</p>
              <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                Policies
              </h2>
            </div>
            {!loading ? (
              <Badge
                variant="secondary"
                className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
              >
                {policies.length} polic{policies.length === 1 ? "y" : "ies"}
              </Badge>
            ) : null}
          </div>

          {loading ? (
            <p className="card-prose">Loading…</p>
          ) : policies.length === 0 ? (
            <div className="settings-empty">
              <p className="card-prose">No policies yet.</p>
              <p className="card-prose mt-2">
                Create a keyword or manual policy above to pause risky agent
                actions.
              </p>
            </div>
          ) : (
            <Card className="settings-card overflow-hidden gap-0 py-0">
              <div className="overflow-hidden rounded-xl border border-[var(--border)]">
                <Table>
                  <TableHeader>
                    <TableRow className="border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]">
                      <TableHead className="text-[var(--muted-foreground)]">
                        Name
                      </TableHead>
                      <TableHead className="text-[var(--muted-foreground)]">
                        Trigger
                      </TableHead>
                      <TableHead className="text-[var(--muted-foreground)]">
                        Resolve role
                      </TableHead>
                      <TableHead className="text-[var(--muted-foreground)]">
                        Status
                      </TableHead>
                      <TableHead className="w-28 text-right text-[var(--muted-foreground)]">
                        {" "}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {policies.map((policy) => (
                      <TableRow
                        key={policy.id}
                        className="border-[var(--border)]"
                      >
                        <TableCell className="font-medium text-[var(--foreground)]">
                          {policy.name}
                        </TableCell>
                        <TableCell className="text-[var(--muted-foreground)]">
                          <span className="font-medium text-[var(--foreground)]">
                            {policy.triggerType}
                          </span>
                          {policy.triggerType === "keyword" ? (
                            <span className="mt-0.5 block text-meta">
                              {formatKeywords(policy.triggerConfig) || "—"}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="secondary"
                            className="badge-section rounded-full"
                          >
                            {policy.requiredRole}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {policy.active ? (
                            <Badge className="rounded-full badge-section">
                              active
                            </Badge>
                          ) : (
                            <Badge
                              variant="secondary"
                              className="rounded-full bg-[var(--surface-2)] text-[var(--muted-foreground)]"
                            >
                              inactive
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void toggleActive(policy)}
                            className="border-[var(--border)]"
                          >
                            {policy.active ? "Disable" : "Enable"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
        </section>
      </div>
    </main>
  );
}
