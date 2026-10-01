"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Brain,
  Building2,
  Check,
  CircleCheck,
  CircleX,
  Clock,
  FolderKanban,
  Inbox,
  Layers,
  Link2,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";

type MemoryFact = {
  id: string;
  fact: string;
  scope: string;
  scopeId: string | null;
  sourceSessionId: string | null;
  sourceEventSeq: number | null;
  status: string;
  createdAt: string | null;
};

const FILTERS = ["pending", "curated", "rejected", "all"] as const;
type Filter = (typeof FILTERS)[number];

const FILTER_META: Record<
  Filter,
  { label: string; icon: LucideIcon; empty: { icon: LucideIcon; title: string; description: string } }
> = {
  pending: {
    label: "Pending",
    icon: Clock,
    empty: {
      icon: Inbox,
      title: "Nothing waiting for review",
      description:
        "When sessions extract memory, new facts land here so someone can approve or reject them.",
    },
  },
  curated: {
    label: "Curated",
    icon: CircleCheck,
    empty: {
      icon: CircleCheck,
      title: "No curated facts yet",
      description: "Facts you approve show up here and become trusted org memory.",
    },
  },
  rejected: {
    label: "Rejected",
    icon: CircleX,
    empty: {
      icon: CircleX,
      title: "No rejected facts",
      description: "Facts you reject are kept here for reference.",
    },
  },
  all: {
    label: "All",
    icon: Layers,
    empty: {
      icon: Brain,
      title: "No memory yet",
      description:
        "Use the Memory button in a session’s toolbar to capture facts your team can reuse.",
    },
  },
};

const SCOPE_META: Record<
  string,
  { label: string; icon: LucideIcon; className: string; hint: string }
> = {
  company: {
    label: "Company",
    icon: Building2,
    className: "meta-pill-scope-company",
    hint: "Visible to everyone in the organization",
  },
  team: {
    label: "Team",
    icon: Users,
    className: "meta-pill-scope-team",
    hint: "Shared with your team",
  },
  project: {
    label: "Project",
    icon: FolderKanban,
    className: "meta-pill-scope-project",
    hint: "Only used in the session it came from",
  },
  personal: {
    label: "Personal",
    icon: User,
    className: "meta-pill-scope-personal",
    hint: "Only visible to the person it belongs to",
  },
};

function scopeMeta(scope: string) {
  return (
    SCOPE_META[scope] ?? {
      label: scope.replace(/_/g, " "),
      icon: Layers,
      className: "meta-pill-scope-personal",
      hint: "Memory scope",
    }
  );
}

function statusPill(status: string) {
  if (status === "pending") {
    return { label: "Pending", className: "meta-pill-pending" };
  }
  if (status === "curated") {
    return { label: "Curated", className: "meta-pill-success" };
  }
  if (status === "rejected") {
    return { label: "Rejected", className: "meta-pill-danger" };
  }
  return { label: status, className: "" };
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function FactCard({
  fact,
  busy,
  onCurate,
}: {
  fact: MemoryFact;
  busy: boolean;
  onCurate: (status: "curated" | "rejected") => void;
}) {
  const scope = scopeMeta(fact.scope);
  const status = statusPill(fact.status);
  const ScopeIcon = scope.icon;
  const isPending = fact.status === "pending";

  return (
    <article
      className={cn(
        "overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)] transition-colors",
        fact.status === "rejected" && "bg-[color-mix(in_srgb,var(--surface-2)_35%,var(--card))]"
      )}
    >
      <div className="px-5 pt-4 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn("meta-pill", scope.className)}
            title={scope.hint}
            data-testid="memory-fact-scope"
          >
            <ScopeIcon className="size-3" aria-hidden />
            {scope.label}
          </span>
          <span className={cn("meta-pill", status.className)}>
            <span className="meta-pill-dot" aria-hidden />
            {status.label}
          </span>
          {fact.createdAt ? (
            <span className="ml-auto text-xs text-[var(--text-tertiary)]">
              Extracted {formatDate(fact.createdAt)}
            </span>
          ) : null}
        </div>
        <p
          className={cn(
            "mt-3 text-[15px] leading-relaxed",
            fact.status === "rejected"
              ? "text-[var(--muted-foreground)] line-through decoration-[var(--border)]"
              : "text-[var(--foreground)]"
          )}
        >
          {fact.fact}
        </p>
      </div>

      {fact.sourceSessionId || isPending ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_35%,transparent)] px-5 py-2.5">
          {fact.sourceSessionId ? (
            <Link
              href={`/sessions/${fact.sourceSessionId}`}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] underline-offset-2 transition-colors hover:text-[var(--foreground)] hover:underline"
              data-testid="memory-fact-source"
            >
              <Link2 className="size-3.5" aria-hidden />
              Source session
              {fact.sourceEventSeq != null
                ? ` · event #${fact.sourceEventSeq}`
                : ""}
            </Link>
          ) : (
            <span className="text-xs text-[var(--text-tertiary)]">
              No source session
            </span>
          )}
          {isPending ? (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => onCurate("rejected")}
                data-testid={`memory-reject-${fact.id}`}
                className="h-8 gap-1.5 rounded-[var(--radius)] border-[var(--danger-border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
              >
                <X className="size-3.5" aria-hidden />
                Reject
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => onCurate("curated")}
                data-testid={`memory-approve-${fact.id}`}
                className="h-8 gap-1.5 rounded-[var(--radius)] bg-[var(--accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--mp-accent-hover)] disabled:opacity-80"
              >
                <Check className="size-3.5" aria-hidden />
                Approve
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export default function MemoryCurationClient() {
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("pending");

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/org/memory?status=${filter}`);
    const data = (await res.json().catch(() => null)) as {
      facts?: MemoryFact[];
      error?: string;
    } | null;
    if (!res.ok) {
      setError(
        data?.error ?? `Couldn't load memory facts (error ${res.status}).`
      );
      setLoading(false);
      return;
    }
    setFacts(data?.facts ?? []);
    setLoading(false);
  }, [filter]);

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

  async function curate(id: string, status: "curated" | "rejected") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/org/memory/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          data?.error ?? `Couldn't update this fact (error ${res.status}).`
        );
      }
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't update this fact."
      );
    } finally {
      setBusyId(null);
    }
  }

  const empty = FILTER_META[filter].empty;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="memory">
        <PageHeader
          section="memory"
          title="Memory"
          description="Review facts extracted from sessions before they become trusted org memory that agents can draw on."
        />

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Curation</p>
              <h2 className="app-card-title mt-1.5">Review queue</h2>
            </div>
            {!loading ? (
              <span className="meta-pill" data-testid="memory-count">
                {facts.length} fact{facts.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>

          <SegmentedControl
            aria-label="Memory status filter"
            options={FILTERS.map((f) => {
              const Icon = FILTER_META[f].icon;
              return {
                value: f,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Icon className="size-3.5" aria-hidden />
                    {FILTER_META[f].label}
                  </span>
                ),
              };
            })}
            value={filter}
            onValueChange={setFilter}
            itemTestId={(f) => `memory-filter-${f}`}
          />

          {error ? (
            <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
              {error}
            </p>
          ) : null}

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]"
                />
              ))}
            </div>
          ) : facts.length === 0 ? (
            <EmptyState
              icon={empty.icon}
              title={empty.title}
              description={empty.description}
              className="py-14"
              data-testid="memory-empty"
            />
          ) : (
            <ul className="space-y-3">
              {facts.map((fact) => (
                <li key={fact.id} data-testid={`memory-fact-${fact.id}`}>
                  <FactCard
                    fact={fact}
                    busy={busyId === fact.id}
                    onCurate={(status) => void curate(fact.id, status)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3" aria-labelledby="memory-scopes-title">
          <p id="memory-scopes-title" className="text-section-label">
            Scopes
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(["company", "team", "project", "personal"] as const).map((s) => {
              const meta = SCOPE_META[s];
              const Icon = meta.icon;
              return (
                <div
                  key={s}
                  className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)] px-4 py-3"
                >
                  <span className={cn("meta-pill", meta.className)}>
                    <Icon className="size-3" aria-hidden />
                    {meta.label}
                  </span>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-tertiary)]">
                    {meta.hint}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
