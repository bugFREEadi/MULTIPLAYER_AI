"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { MessageText } from "@/components/message-text";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

type SessionEvent = {
  id: string;
  sequenceNumber: number;
  eventType: string;
  payload: Record<string, unknown>;
};

type SessionDetail = {
  id: string;
  title: string | null;
  parentSessionId?: string | null;
  forkedFromEventSeq?: number | null;
};

function eventLabel(event: SessionEvent): string {
  const payload = event.payload;
  if (typeof payload.content === "string") return payload.content;
  if (event.eventType === "checkpoint_raised") {
    return typeof payload.policy_name === "string"
      ? `checkpoint: ${payload.policy_name}`
      : "checkpoint";
  }
  return event.eventType;
}

function eventTypeLabel(eventType: string): string {
  return eventType.replaceAll("_", " ");
}

/** Conversation-like surfaces — same restraint as Session Detail bubbles. */
function eventSurfaceClass(eventType: string): string {
  if (eventType === "user_message") {
    return "bg-[var(--chat-user)] text-[var(--chat-user-fg)]";
  }
  if (eventType === "agent_message" || eventType === "agent_tool_call") {
    return "bg-[var(--surface-2)] text-[var(--chat-agent-fg)]";
  }
  if (
    eventType === "checkpoint_raised" ||
    eventType === "checkpoint_resolved"
  ) {
    return "border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--foreground)]";
  }
  return "border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--foreground)]";
}

function TimelineColumn({
  label,
  session,
  events,
}: {
  label: string;
  session: SessionDetail | null;
  events: SessionEvent[];
}) {
  return (
    <section className="min-w-0 overflow-visible rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)]">
      {/*
        Block layout (not sticky/absolute header): prevents event cards from
        painting under the session header. Column grows with content; page scrolls.
      */}
      <div className="border-b border-[var(--border-subtle)] px-4 py-3">
        <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
          {label}
        </p>
        <h2 className="mt-0.5 truncate text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
          {session?.title?.trim() || "Untitled"}
        </h2>
        {session ? (
          <p className="mt-1 font-mono text-[11px] text-[var(--text-tertiary)]">
            {session.id.slice(0, 8)}…
            {" · "}
            <Link
              href={`/sessions/${session.id}`}
              className="text-[var(--accent-pink)] underline-offset-2 hover:underline"
            >
              Open
            </Link>
          </p>
        ) : (
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">Loading…</p>
        )}
      </div>

      <ul className="space-y-2 overflow-visible p-3">
        {events.map((event) => {
          const isUser = event.eventType === "user_message";
          const isAgent =
            event.eventType === "agent_message" ||
            event.eventType === "agent_tool_call";
          const metaMuted = isUser
            ? "text-white/55"
            : "text-[var(--text-tertiary)]";
          return (
            <li
              key={event.id}
              className={`rounded-lg px-3.5 py-2 text-[14px] leading-[1.55] ${
                isUser ? "rounded-br-sm" : isAgent ? "rounded-bl-sm" : ""
              } ${eventSurfaceClass(event.eventType)}`}
            >
              <p className={`text-[11px] font-medium ${metaMuted}`}>
                #{event.sequenceNumber} · {eventTypeLabel(event.eventType)}
              </p>
              <MessageText className="mt-1">{eventLabel(event)}</MessageText>
            </li>
          );
        })}
        {events.length === 0 ? (
          <li className="px-1 py-6 text-center text-sm text-[var(--muted-foreground)]">
            No events
          </li>
        ) : null}
      </ul>
    </section>
  );
}

export default function BranchCompareClient() {
  const search = useSearchParams();
  const router = useRouter();
  const leftId = search.get("left");
  const rightId = search.get("right");
  const rejectId = search.get("reject");

  const [leftSession, setLeftSession] = useState<SessionDetail | null>(null);
  const [rightSession, setRightSession] = useState<SessionDetail | null>(null);
  const [leftEvents, setLeftEvents] = useState<SessionEvent[]>([]);
  const [rightEvents, setRightEvents] = useState<SessionEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  const [rejectOther, setRejectOther] = useState(Boolean(rejectId));
  const [merging, setMerging] = useState(false);
  const [mergeResult, setMergeResult] = useState<string | null>(null);
  const [canMerge, setCanMerge] = useState(false);

  const loadSide = useCallback(async (id: string) => {
    const [detailRes, eventsRes] = await Promise.all([
      fetch(`/api/sessions/${id}`),
      fetch(`/api/sessions/${id}/events`),
    ]);
    const detail = (await detailRes.json()) as {
      session?: SessionDetail;
      permissions?: { canMerge?: boolean };
      error?: string;
    };
    const eventsBody = (await eventsRes.json()) as {
      events?: SessionEvent[];
      error?: string;
    };
    if (!detailRes.ok || !detail.session) {
      throw new Error(detail.error ?? `Failed to load session ${id}`);
    }
    if (!eventsRes.ok) {
      throw new Error(eventsBody.error ?? `Failed to load events for ${id}`);
    }
    return {
      session: detail.session,
      events: eventsBody.events ?? [],
      canMerge: Boolean(detail.permissions?.canMerge),
    };
  }, []);

  useEffect(() => {
    if (!leftId || !rightId) {
      setError(
        "Pick two sessions to compare. Open this from a session's branch list."
      );
      return;
    }
    void (async () => {
      try {
        setError(null);
        const [left, right] = await Promise.all([
          loadSide(leftId),
          loadSide(rightId),
        ]);
        setLeftSession(left.session);
        setLeftEvents(left.events);
        setRightSession(right.session);
        setRightEvents(right.events);
        setCanMerge(left.canMerge);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load");
      }
    })();
  }, [leftId, rightId, loadSide]);

  async function onMerge(e: FormEvent) {
    e.preventDefault();
    if (!leftId || !rightId || !summary.trim()) return;
    setMerging(true);
    setError(null);
    setMergeResult(null);
    try {
      const rejectedBranches =
        rejectOther && rejectId && rejectId !== rightId ? [rejectId] : [];

      const res = await fetch(`/api/sessions/${leftId}/merge`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sourceSessionId: rightId,
          mergeSummary: summary.trim(),
          rejectedBranches,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        merge?: { id: string; rejectedBranches?: string[] | null };
        error?: string;
      } | null;
      if (!res.ok || !data?.merge) {
        throw new Error(data?.error ?? `Merge failed (${res.status})`);
      }
      setMergeResult(data.merge.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Merge failed");
    } finally {
      setMerging(false);
    }
  }

  if (!leftId || !rightId) {
    return (
      <main className="settings-page" data-section="compare">
        <PageHeader
          section="compare"
          title="Compare branches"
          description="Pick two sessions to compare. Open this from a session's branch list."
        />
        <p className="mt-4 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error ??
            "Pick two sessions to compare. Open this from a session's branch list."}
        </p>
      </main>
    );
  }

  return (
    <main className="h-full overflow-y-auto" data-section="compare">
      <div className="settings-page space-y-6 pb-10">
        <PageHeader
          section="compare"
          title="Compare branches"
          description="Side-by-side event timelines. Record a merge decision when you have permission."
          actions={
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => router.back()}
                className="text-sm text-[var(--muted-foreground)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
              >
                ← Back
              </button>
              <Link
                href={`/sessions/${leftId}`}
                className="text-sm font-medium text-[var(--accent-pink)] underline-offset-2 hover:underline"
              >
                Open left →
              </Link>
            </div>
          }
        />

        {error ? (
          <p className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <TimelineColumn
            label="Left / target"
            session={leftSession}
            events={leftEvents}
          />
          <TimelineColumn
            label="Right / source"
            session={rightSession}
            events={rightEvents}
          />
        </div>

        {canMerge ? (
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-5 py-5">
            <h2 className="text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
              Save merge record
            </h2>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              Does not auto-merge event content — stores your summary and any
              rejected alternatives for the audit trail.
            </p>
            <form onSubmit={onMerge} className="mt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="merge-summary" className="form-label">
                  Merge summary
                </Label>
                <textarea
                  id="merge-summary"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={3}
                  placeholder="Describe why this branch was chosen…"
                  className="section-ring-focus w-full rounded-md border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--text-tertiary)]"
                  required
                />
                <p className="form-helper">
                  Visible on the audit trail for this target session.
                </p>
              </div>
              {rejectId ? (
                <label className="flex items-center gap-2.5 text-sm text-[var(--muted-foreground)]">
                  <Checkbox
                    checked={rejectOther}
                    onCheckedChange={(v) => setRejectOther(Boolean(v))}
                  />
                  Mark session {rejectId.slice(0, 8)}… as rejected
                </label>
              ) : (
                <p className="form-helper">
                  Optional: add{" "}
                  <code className="rounded-md border border-[var(--border-subtle)] bg-[var(--background)] px-1.5 py-0.5 font-mono text-[11px]">
                    &reject=&lt;otherBranchId&gt;
                  </code>{" "}
                  to the URL to record a rejected alternative.
                </p>
              )}
              <Button
                type="submit"
                disabled={merging || !summary.trim()}
                size="sm"
                className="btn-section h-9 min-w-[10rem] px-4 text-sm font-medium"
              >
                {merging ? "Saving…" : "Save merge record"}
              </Button>
              {mergeResult ? (
                <p className="text-sm text-[var(--muted-foreground)]">
                  Merge recorded ({mergeResult.slice(0, 8)}…)
                </p>
              ) : null}
            </form>
          </section>
        ) : null}
      </div>
    </main>
  );
}
