"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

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

export default function MemoryCurationClient() {
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/org/memory?status=${filter}`);
    const data = (await res.json().catch(() => null)) as {
      facts?: MemoryFact[];
      error?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error ?? `Failed to load (${res.status})`);
      setLoading(false);
      return;
    }
    setFacts(data?.facts ?? []);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    setLoading(true);
    void load();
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
        throw new Error(data?.error ?? `Update failed (${res.status})`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="memory">
        <PageHeader
          section="memory"
          title="Memory"
          description="Review pending facts before they become authoritative org memory."
        />

        <div
          className="settings-tabs"
          role="tablist"
          aria-label="Memory status filter"
        >
          {FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={filter === s}
              aria-pressed={filter === s}
              data-active={filter === s}
              onClick={() => setFilter(s)}
              className="settings-tab"
            >
              {s}
            </button>
          ))}
        </div>

        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        {loading ? (
          <p className="card-prose">Loading…</p>
        ) : facts.length === 0 ? (
          <div className="settings-empty" data-testid="memory-empty">
            <p className="text-lg font-semibold text-[var(--foreground)]">
              No facts in this view.
            </p>
            <p className="card-prose mx-auto mt-2 max-w-md">
              {filter === "pending"
                ? "When sessions extract memory, pending facts will appear here for review."
                : filter === "curated"
                  ? "Approved facts will show up here once you curate them."
                  : filter === "rejected"
                    ? "Rejected facts will appear here after you dismiss them."
                    : "No memory facts match this filter yet."}
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {facts.map((fact) => (
              <li key={fact.id} data-testid={`memory-fact-${fact.id}`}>
                <Card className="settings-card gap-0 py-0 section-card-hover transition-colors">
                  <p className="card-prose text-[var(--foreground)]">
                    {fact.fact}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge
                      variant="secondary"
                      className="rounded-full bg-[var(--surface-2)] text-[var(--muted-foreground)]"
                    >
                      {fact.scope}
                    </Badge>
                    <Badge
                      className={
                        fact.status === "pending"
                          ? "rounded-full border border-[var(--accent-cream-border)] bg-[var(--accent-cream)] text-[var(--accent-cream-fg)]"
                          : fact.status === "rejected"
                            ? "rounded-full border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[#ffb4b2]"
                            : "rounded-full badge-section"
                      }
                    >
                      {fact.status}
                    </Badge>
                    {fact.sourceSessionId ? (
                      <Link
                        href={`/sessions/${fact.sourceSessionId}`}
                        className="text-sm section-link underline-offset-2 hover:underline"
                      >
                        source session
                        {fact.sourceEventSeq != null
                          ? ` #${fact.sourceEventSeq}`
                          : ""}
                      </Link>
                    ) : null}
                  </div>
                  {fact.status === "pending" ? (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={busyId === fact.id}
                        onClick={() => void curate(fact.id, "curated")}
                        className="btn-section font-semibold"
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busyId === fact.id}
                        onClick={() => void curate(fact.id, "rejected")}
                        className="border-[var(--border)]"
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
