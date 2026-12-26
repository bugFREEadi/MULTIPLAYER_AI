"use client";

import { useState } from "react";
import {
  deriveRelatedContext,
  type RelatedContextItem,
  type RelatedContextPayload,
  type RelatedContextSourceResult,
} from "@/lib/context-spine-shared";
import { Button } from "@/components/ui/button";

type SessionEvent = {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
};

const SOURCE_LABEL: Record<RelatedContextItem["source"], string> = {
  github: "GitHub",
  linear: "Linear",
  notion: "Notion",
};

export function RelatedContextPanel({
  events,
  sessionId,
  sessionTitle,
  canRequestIssue = false,
  paused = false,
  onRequested,
}: {
  events: SessionEvent[];
  sessionId?: string;
  sessionTitle?: string | null;
  /** Owner, Pilot or Co-Pilot on an active session. */
  canRequestIssue?: boolean;
  paused?: boolean;
  onRequested?: () => void | Promise<void>;
}) {
  const ctx = deriveRelatedContext(events);
  if (!ctx) return null;

  const linear = ctx.sources.find((s) => s.source === "linear");
  const linearUsable = Boolean(linear && linear.status !== "not_connected");

  return (
    <section
      data-testid="related-context-panel"
      className="rounded-md border border-[var(--info-border)] bg-[var(--info-bg)] px-3 py-2"
    >
      <h2 className="text-[10px] font-medium uppercase tracking-wide text-[var(--info)]">
        Related context
      </h2>
      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
        Fetched from connected tools when the session was created
        {ctx.subject ? ` · subject: “${ctx.subject}”` : ""}
        {ctx.keywords.length > 0
          ? ` · keywords: ${ctx.keywords.join(", ")}`
          : ""}
      </p>
      <SourceSummary sources={ctx.sources} />
      <RelatedContextBody ctx={ctx} />
      {canRequestIssue && linearUsable && sessionId ? (
        <RequestLinearIssue
          sessionId={sessionId}
          defaultTitle={sessionTitle ?? ctx.subject}
          paused={paused}
          onRequested={onRequested}
        />
      ) : null}
    </section>
  );
}

function sourceStatusText(s: RelatedContextSourceResult) {
  switch (s.status) {
    case "ok":
      return "found matches";
    case "empty":
      return "nothing matched";
    case "not_connected":
      return "not connected";
    case "not_allowed":
      return s.detail?.startsWith("Restricted") ? "restricted" : "needs a checkpoint, skipped";
    case "error":
      return "could not fetch";
  }
}

function SourceSummary({ sources }: { sources: RelatedContextSourceResult[] }) {
  if (sources.length === 0) return null;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5" data-testid="related-context-sources">
      {sources.map((s) => (
        <li
          key={s.source}
          data-testid={`related-context-source-${s.source}`}
          data-status={s.status}
          className="meta-pill text-[11px]"
          title={s.detail ?? undefined}
        >
          {SOURCE_LABEL[s.source]} · {sourceStatusText(s)}
        </li>
      ))}
    </ul>
  );
}

function RelatedContextBody({ ctx }: { ctx: RelatedContextPayload }) {
  if (ctx.items.length === 0 && ctx.status === "not_connected") {
    return (
      <p className="mt-2 text-sm text-[var(--muted-foreground)]" data-testid="related-context-empty">
        No tools are connected yet. Connect GitHub, Linear or Notion under
        Settings → Tools to surface related issues and pages here.
      </p>
    );
  }

  if (ctx.items.length === 0 && ctx.status === "error") {
    return (
      <p className="mt-2 text-sm text-[var(--danger)]" data-testid="related-context-empty">
        Could not fetch related context
        {ctx.detail ? `: ${ctx.detail}` : "."}
      </p>
    );
  }

  if (ctx.items.length === 0) {
    return (
      <p className="mt-2 text-sm text-[var(--muted-foreground)]" data-testid="related-context-empty">
        No related context found.
      </p>
    );
  }

  return (
    <ul className="mt-2 space-y-1.5" data-testid="related-context-list">
      {ctx.items.map((item) => (
        <RelatedContextRow key={`${item.source}-${item.kind}-${item.id}`} item={item} />
      ))}
    </ul>
  );
}

function safeHref(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function RelatedContextRow({ item }: { item: RelatedContextItem }) {
  const label =
    item.kind === "pull_request" ? "PR" : item.kind === "page" ? "Page" : "Issue";
  const ref =
    item.source === "github" && item.number != null
      ? ` #${item.number}`
      : item.identifier
        ? ` ${item.identifier}`
        : "";
  const href = safeHref(item.url);
  const testId =
    item.source === "github"
      ? `related-context-link-${item.number}`
      : `related-context-link-${item.source}-${item.identifier ?? item.id}`;
  const text = `${label}${ref}: ${item.title}`;
  return (
    <li className="text-sm text-[var(--foreground)]" data-source={item.source}>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="font-medium underline"
          data-testid={testId}
        >
          {text}
        </a>
      ) : (
        <span className="font-medium" data-testid={testId}>
          {text}
        </span>
      )}
      <span className="ml-2 text-xs text-[var(--muted-foreground)]">
        {item.repo ?? SOURCE_LABEL[item.source]} · {item.state}
      </span>
    </li>
  );
}

function RequestLinearIssue({
  sessionId,
  defaultTitle,
  paused,
  onRequested,
}: {
  sessionId: string;
  defaultTitle: string;
  paused: boolean;
  onRequested?: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/connectors/linear/issues`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, description }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? "Couldn't request the issue.");
      }
      setDone(true);
      setOpen(false);
      await onRequested?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="mt-2 text-xs text-[var(--muted-foreground)]" data-testid="linear-issue-requested">
        Issue requested. It will be created once the checkpoint is approved.
      </p>
    );
  }

  if (!open) {
    return (
      <div className="mt-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={paused}
          onClick={() => setOpen(true)}
          data-testid="linear-issue-open"
          title={paused ? "Resolve the pending checkpoint first" : undefined}
        >
          Create Linear issue
        </Button>
      </div>
    );
  }

  return (
    <form
      className="mt-2 space-y-2"
      data-testid="linear-issue-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <input
        className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm"
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Issue title"
        aria-label="Issue title"
        data-testid="linear-issue-title"
      />
      <textarea
        className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm"
        value={description}
        maxLength={4000}
        rows={2}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="What should the issue say? (optional)"
        aria-label="Issue description"
        data-testid="linear-issue-description"
      />
      <p className="text-xs text-[var(--muted-foreground)]">
        Creating an issue waits for a checkpoint. Nothing is sent to Linear until it is approved.
      </p>
      {error ? (
        <p className="text-xs text-[var(--danger)]" data-testid="linear-issue-error">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || title.trim().length < 3} data-testid="linear-issue-submit">
          {busy ? "Requesting…" : "Request issue"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
