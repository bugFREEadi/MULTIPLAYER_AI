"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Hand,
  Plus,
  Power,
  ShieldCheck,
  TextSearch,
  UserCheck,
  X,
} from "lucide-react";
import {
  DEFAULT_ENG_OPS_KEYWORDS,
  keywordList,
} from "@/lib/checkpoints/checkpoints-shared";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type Policy = {
  id: string;
  name: string;
  triggerType: string;
  triggerConfig: Record<string, unknown>;
  requiredRole: string;
  active: boolean;
};

const TRIGGER_OPTIONS = [
  { value: "keyword", label: "Keyword" },
  { value: "manual", label: "Manual" },
];

const ROLE_OPTIONS = [
  { value: "owner", label: "Owner" },
  { value: "pilot", label: "Pilot" },
  { value: "co_pilot", label: "Co-pilot" },
  { value: "reviewer", label: "Reviewer" },
];

function roleLabel(role: string) {
  return ROLE_OPTIONS.find((o) => o.value === role)?.label ?? role;
}

function triggerLabel(trigger: string) {
  return (
    TRIGGER_OPTIONS.find((o) => o.value === trigger)?.label ??
    trigger.replace(/_/g, " ")
  );
}

const MAX_ROW_KEYWORDS = 4;

function FormBand({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-4 border-t border-[var(--border-subtle)] px-6 py-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
      <div>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          {title}
        </h3>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
          {description}
        </p>
        {aside}
      </div>
      <div className="min-w-0 max-w-2xl">{children}</div>
    </div>
  );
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
      setError(data?.error ?? `Couldn't load policies (error ${res.status}).`);
      setLoading(false);
      return;
    }
    setPolicies(data?.policies ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const onWs = () => void load();
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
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
        throw new Error("Add at least one keyword.");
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
        throw new Error(
          data?.error ?? `Couldn't create policy (error ${res.status}).`
        );
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create policy.");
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
      setError(data?.error ?? `Couldn't update policy (error ${res.status}).`);
      return;
    }
    await load();
  }

  const activeCount = policies.filter((p) => p.active).length;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="policies">
        <PageHeader
          section="policies"
          title="Checkpoint policies"
          description="Rules that pause a session for human review before the agent acts, and which role on your team can resolve them."
        />

        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="px-6 pt-6 pb-5">
            <p className="text-section-label">Author</p>
            <h2 className="app-card-title mt-1.5">Create policy</h2>
            <p className="app-card-description">
              Define when a session should pause and which role can resolve the
              checkpoint.
            </p>
          </div>

          <form onSubmit={onCreate}>
            <FormBand
              title="Details"
              description="Name the policy, choose what triggers it, and who can resolve it."
            >
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="policy-name" className="form-label text-sm">
                    Name
                  </Label>
                  <Input
                    id="policy-name"
                    className="section-ring-focus h-9 bg-[var(--surface)] text-sm"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="policy-trigger-type"
                      className="form-label text-sm"
                    >
                      Trigger type
                    </Label>
                    <Select
                      items={TRIGGER_OPTIONS}
                      value={triggerType}
                      onValueChange={(v) => {
                        if (v === "keyword" || v === "manual") setTriggerType(v);
                      }}
                    >
                      <SelectTrigger
                        id="policy-trigger-type"
                        data-testid="policy-trigger-type"
                        className="h-9 w-full text-sm"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent align="start" alignItemWithTrigger={false}>
                        {TRIGGER_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs leading-relaxed text-[var(--text-tertiary)]">
                      {triggerType === "keyword"
                        ? "Pauses when a message contains one of the keywords below."
                        : "Pauses only when someone raises a checkpoint by hand."}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="policy-required-role"
                      className="form-label text-sm"
                    >
                      Required role to resolve
                    </Label>
                    <Select
                      items={ROLE_OPTIONS}
                      value={requiredRole}
                      onValueChange={(v) => {
                        if (v) setRequiredRole(String(v));
                      }}
                    >
                      <SelectTrigger
                        id="policy-required-role"
                        data-testid="policy-required-role"
                        className="h-9 w-full text-sm"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent align="start" alignItemWithTrigger={false}>
                        {ROLE_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs leading-relaxed text-[var(--text-tertiary)]">
                      Only this role can approve or reject the paused action.
                    </p>
                  </div>
                </div>
              </div>
            </FormBand>

            {triggerType === "keyword" ? (
              <FormBand
                title="Keywords"
                description="Matching is case-insensitive and also catches the keyword inside longer phrases. The defaults cover common engineering and ops risks."
                aside={
                  <span className="meta-pill mt-3" data-testid="keyword-count">
                    {keywords.length} keyword{keywords.length === 1 ? "" : "s"}
                  </span>
                }
              >
                <div className="space-y-3">
                  <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_45%,transparent)] p-3">
                    {keywords.length > 0 ? (
                      <ul
                        data-testid="keyword-chips"
                        className="flex flex-wrap gap-1.5"
                      >
                        {keywords.map((kw, i) => (
                          <li
                            key={`${kw}-${i}`}
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] pr-1 pl-2.5 text-[13px] text-[var(--foreground)]"
                          >
                            {kw}
                            <button
                              type="button"
                              aria-label={`Remove ${kw}`}
                              data-testid={`remove-keyword-${i}`}
                              onClick={() => removeKeyword(i)}
                              className="inline-flex size-5 items-center justify-center rounded-full text-[var(--text-tertiary)] transition-colors hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                            >
                              <X className="size-3" strokeWidth={2.25} aria-hidden />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p
                        data-testid="keyword-chips"
                        className="py-1 text-[13px] text-[var(--text-tertiary)]"
                      >
                        No keywords yet. Add at least one below.
                      </p>
                    )}
                  </div>
                  <InputGroup>
                    <InputGroupInput
                      data-testid="keyword-draft"
                      aria-label="Add custom keyword"
                      className="pl-3 text-sm"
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
                    <InputGroupAddon align="inline-end" className="pr-1">
                      <InputGroupButton
                        data-testid="add-keyword"
                        onClick={addKeyword}
                        disabled={!keywordDraft.trim()}
                        className="h-7 gap-1 rounded-[calc(var(--radius)-1px)] border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2.5 text-[13px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                      >
                        <Plus className="size-3.5" aria-hidden />
                        Add
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                </div>
              </FormBand>
            ) : null}

            <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
              <Button
                type="submit"
                disabled={saving}
                className="h-9 min-w-[8.5rem] gap-1.5 rounded-[var(--radius)] bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--mp-accent-hover)] disabled:opacity-80"
              >
                {saving ? null : <Plus className="size-4" aria-hidden />}
                {saving ? "Saving…" : "Create policy"}
              </Button>
            </div>
          </form>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Library</p>
              <h2 className="app-card-title mt-1.5">Policies</h2>
            </div>
            {!loading ? (
              <div className="flex gap-2">
                {policies.length > 0 ? (
                  <span className="meta-pill meta-pill-success">
                    <span className="meta-pill-dot" aria-hidden />
                    {activeCount} active
                  </span>
                ) : null}
                <span className="meta-pill">
                  {policies.length} polic{policies.length === 1 ? "y" : "ies"}
                </span>
              </div>
            ) : null}
          </div>

          {loading ? (
            <div className="app-card h-32 animate-pulse" aria-busy="true" />
          ) : policies.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No policies yet"
              description="Create a keyword or manual policy above to pause risky agent actions for review."
              className="py-12"
              data-testid="policies-empty"
            />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
              {policies.map((policy) => {
                const kws =
                  policy.triggerType === "keyword"
                    ? keywordList(policy.triggerConfig)
                    : [];
                const TriggerIcon =
                  policy.triggerType === "manual" ? Hand : TextSearch;
                return (
                  <li
                    key={policy.id}
                    data-testid={`policy-row-${policy.id}`}
                    className={cn(
                      "flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[color-mix(in_srgb,var(--surface-2)_35%,transparent)] sm:flex-row sm:items-center sm:gap-4",
                      !policy.active &&
                        "bg-[color-mix(in_srgb,var(--surface-2)_30%,transparent)]"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "hidden size-9 shrink-0 items-center justify-center rounded-[var(--radius-card)] border sm:flex",
                        policy.active
                          ? "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--foreground)]"
                          : "border-dashed border-[var(--border)] text-[var(--text-tertiary)]"
                      )}
                    >
                      <ShieldCheck className="size-4" strokeWidth={1.75} />
                    </span>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={cn(
                            "truncate text-sm font-semibold",
                            policy.active
                              ? "text-[var(--foreground)]"
                              : "text-[var(--muted-foreground)]"
                          )}
                        >
                          {policy.name}
                        </p>
                        <span className="meta-pill" title="Trigger type">
                          <TriggerIcon
                            className="size-3 text-[var(--text-tertiary)]"
                            aria-hidden
                          />
                          {triggerLabel(policy.triggerType)}
                        </span>
                        <span
                          className="meta-pill"
                          title="Required role to resolve"
                        >
                          <UserCheck
                            className="size-3 text-[var(--text-tertiary)]"
                            aria-hidden
                          />
                          {roleLabel(policy.requiredRole)}
                        </span>
                      </div>
                      {policy.triggerType === "keyword" ? (
                        kws.length > 0 ? (
                          <ul className="flex flex-wrap items-center gap-1">
                            {kws.slice(0, MAX_ROW_KEYWORDS).map((k) => (
                              <li
                                key={k}
                                className="rounded-[var(--radius)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
                              >
                                {k}
                              </li>
                            ))}
                            {kws.length > MAX_ROW_KEYWORDS ? (
                              <li className="px-1 text-[11px] text-[var(--text-tertiary)]">
                                +{kws.length - MAX_ROW_KEYWORDS} more
                              </li>
                            ) : null}
                          </ul>
                        ) : (
                          <p className="text-xs text-[var(--text-tertiary)]">
                            No keywords
                          </p>
                        )
                      ) : (
                        <p className="text-xs text-[var(--text-tertiary)]">
                          Raised by hand from a session
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={cn(
                          "meta-pill",
                          policy.active && "meta-pill-success"
                        )}
                      >
                        <span className="meta-pill-dot" aria-hidden />
                        {policy.active ? "Active" : "Inactive"}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        data-testid={`policy-toggle-${policy.id}`}
                        onClick={() => void toggleActive(policy)}
                        className="h-8 gap-1.5 rounded-[var(--radius)] border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                      >
                        <Power className="size-3.5" aria-hidden />
                        {policy.active ? "Disable" : "Enable"}
                      </Button>
                    </div>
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
