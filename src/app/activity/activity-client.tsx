"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  BellRing,
  CheckSquare,
  Inbox,
  KeyRound,
  Lightbulb,
  ListTodo,
  MailOpen,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import type { ActivityInbox, ActivityRow } from "@/lib/activity/inbox";

const KIND_META: Record<ActivityRow["kind"], { label: string; icon: LucideIcon }> = {
  checkpoint: { label: "Checkpoint", icon: CheckSquare },
  suggestion: { label: "Suggestion", icon: Lightbulb },
  access_request: { label: "Access request", icon: KeyRound },
  task: { label: "Task", icon: ListTodo },
  unread: { label: "Unread", icon: MailOpen },
};

function formatWhen(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function Row({ row }: { row: ActivityRow }) {
  const meta = KIND_META[row.kind];
  const Icon = meta.icon;
  return (
    <li>
      <Link
        href={row.href}
        data-testid={`activity-row-${row.kind}`}
        data-session-id={row.sessionId}
        className="app-card flex items-start gap-3 px-4 py-3"
      >
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[6px] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] text-[var(--accent)]">
          <Icon className="size-3.5" aria-hidden strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-[var(--foreground)]">
              {row.title}
            </span>
            {row.createdAt ? (
              <span className="text-xs text-[var(--muted-foreground)]">
                {formatWhen(row.createdAt)}
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 block text-xs text-[var(--muted-foreground)]">
            {row.kind === "unread" ? row.detail : `${meta.label} · ${row.sessionTitle}`}
            {row.kind !== "unread" && row.detail ? ` · ${row.detail}` : ""}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default function ActivityClient() {
  const [inbox, setInbox] = useState<ActivityInbox | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/activity", { cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          setError(
            res.status === 403
              ? "Activity is available to signed-in members."
              : "Could not load activity."
          );
          return;
        }
        const data = (await res.json()) as ActivityInbox;
        if (cancelled) return;
        setError(null);
        setInbox(data);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load activity.");
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  useEffect(() => {
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  const loading = inbox === null && !error;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="sessions">
        <PageHeader
          section="sessions"
          eyebrow="Activity"
          title="Activity"
          description="Decisions waiting on you and sessions with something new, across the sessions you can open."
        />

        {error ? (
          <p className="text-sm text-[var(--muted-foreground)]" data-testid="activity-error">
            {error}
          </p>
        ) : null}

        <section className="space-y-3" data-testid="activity-needs-action">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Needs my action</p>
              <h2 className="app-card-title mt-1.5">
                Checkpoints, suggestions, access requests, and tasks
              </h2>
            </div>
            {inbox ? (
              <span className="meta-pill" data-testid="activity-needs-action-count">
                {inbox.counts.needsAction}
              </span>
            ) : null}
          </div>
          {loading ? (
            <p className="text-sm text-[var(--muted-foreground)]">Loading…</p>
          ) : inbox && inbox.needsAction.length > 0 ? (
            <ul className="space-y-2">
              {inbox.needsAction.map((row) => (
                <Row key={`${row.kind}:${row.id}`} row={row} />
              ))}
            </ul>
          ) : !error ? (
            <EmptyState
              icon={Inbox}
              title="Nothing waiting on you"
              description="Checkpoints you can resolve, suggestions you can review, access requests, and tasks assigned to you show up here."
              data-testid="activity-needs-action-empty"
            />
          ) : null}
        </section>

        <section className="space-y-3" data-testid="activity-unread">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Unread</p>
              <h2 className="app-card-title mt-1.5">Sessions with new messages</h2>
            </div>
            {inbox ? (
              <span className="meta-pill" data-testid="activity-unread-count">
                {inbox.counts.unread}
              </span>
            ) : null}
          </div>
          {loading ? (
            <p className="text-sm text-[var(--muted-foreground)]">Loading…</p>
          ) : inbox && inbox.unread.length > 0 ? (
            <ul className="space-y-2">
              {inbox.unread.map((row) => (
                <Row key={`${row.kind}:${row.id}`} row={row} />
              ))}
            </ul>
          ) : !error ? (
            <EmptyState
              icon={BellRing}
              title="You're caught up"
              description="Sessions you have a seat in will appear here when someone posts after you last read them."
              data-testid="activity-unread-empty"
            />
          ) : null}
        </section>
      </div>
    </main>
  );
}
