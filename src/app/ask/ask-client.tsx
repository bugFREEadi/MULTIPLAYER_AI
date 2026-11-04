"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { BookOpenText, Search, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MessageText } from "@/components/message-text";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { ASK_QUESTION_LIMIT, type AskResult, type AskSource } from "@/lib/ask/types";

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function SourceCard({ source }: { source: AskSource }) {
  const body = (
    <>
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-[var(--muted-foreground)]">
        <span
          className="inline-flex min-w-6 items-center justify-center rounded-[4px] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] px-1.5 font-semibold text-[var(--accent)]"
          data-testid="ask-citation"
        >
          [{source.n}]
        </span>
        <span className="font-medium text-[var(--foreground)]" data-testid="ask-source-session">
          {source.sessionTitle}
        </span>
        <span>{source.author}</span>
        {source.date ? <span>{formatDate(source.date)}</span> : null}
      </span>
      <MessageText className="mt-2 text-sm">{source.excerpt}</MessageText>
    </>
  );
  return (
    <li data-testid={`ask-source-${source.kind}`} data-session-id={source.sessionId ?? ""}>
      {source.href ? (
        <Link href={source.href} className="app-card block px-4 py-3" data-testid="ask-source-link">
          {body}
        </Link>
      ) : (
        <div className="app-card px-4 py-3">{body}</div>
      )}
    </li>
  );
}

export default function AskClient() {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResult | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = (await res.json().catch(() => null)) as
        | (AskResult & { error?: string })
        | { error?: string }
        | null;
      if (!res.ok) {
        setResult(null);
        setError(
          (data && "error" in data && data.error) ||
            (res.status === 429
              ? "You have asked a lot in the last minute. Try again shortly."
              : "Could not search right now.")
        );
        return;
      }
      setResult(data as AskResult);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="sessions">
        <PageHeader
          section="sessions"
          eyebrow="Ask"
          title="Ask your sessions"
          description="Find what was said across the sessions you can open. Every result links to where it was said."
        />

        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row" data-testid="ask-form">
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={ASK_QUESTION_LIMIT}
            placeholder="What did we decide about…"
            aria-label="Question"
            data-testid="ask-input"
            className="h-10 flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)]"
          />
          <Button
            type="submit"
            disabled={busy || question.trim().length < 3}
            data-testid="ask-submit"
            className="h-10 gap-1.5 rounded-[var(--radius)] border-transparent bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--mp-accent-hover)] hover:text-white"
          >
            <Search className="size-4" aria-hidden />
            Ask
          </Button>
        </form>

        {error ? (
          <p className="text-sm text-[var(--destructive)]" data-testid="ask-error">
            {error}
          </p>
        ) : null}

        {result ? (
          <section className="space-y-4" data-testid="ask-results">
            {result.mode === "demo" ? (
              <div
                className="app-card flex items-start gap-3 px-4 py-3"
                data-testid="ask-demo-note"
              >
                <Sparkles className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-[var(--foreground)]">Demo response</p>
                  <p className="text-sm text-[var(--muted-foreground)]">{result.note}</p>
                </div>
              </div>
            ) : result.answer ? (
              <div className="app-card px-4 py-3" data-testid="ask-answer">
                <p className="text-section-label">Summary</p>
                <MessageText className="mt-2 text-sm">{result.answer}</MessageText>
              </div>
            ) : result.note ? (
              <p className="text-sm text-[var(--muted-foreground)]" data-testid="ask-note">
                {result.note}
              </p>
            ) : null}

            <div>
              <p className="text-section-label">
                {result.sources.length === 1 ? "1 result" : `${result.sources.length} results`}
              </p>
              {result.sources.length === 0 ? (
                <EmptyState
                  icon={BookOpenText}
                  title="Nothing matched"
                  description="Try different words. Only sessions you can open are searched."
                  className="mt-3"
                  data-testid="ask-empty"
                />
              ) : (
                <ul className="mt-3 space-y-2">
                  {result.sources.map((source) => (
                    <SourceCard key={`${source.kind}:${source.eventId ?? source.n}`} source={source} />
                  ))}
                </ul>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
