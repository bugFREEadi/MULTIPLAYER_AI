/**
 * Client-safe Context Spine types + pure helpers (Feature 2.5 / Step 21).
 * No DB, auth, or GitHub I/O — safe to import from Client Components.
 */
import type { SessionTemplateId } from "@/lib/sessions/session-templates";

export type RelatedContextSource = "github" | "linear" | "notion";

export type RelatedContextItem = {
  source: RelatedContextSource;
  kind: "issue" | "pull_request" | "page";
  id: number | string;
  /** GitHub issue / PR number; null for other sources. */
  number: number | null;
  /** Linear identifier such as OPS-142; null for other sources. */
  identifier?: string | null;
  title: string;
  url: string;
  /** GitHub repo or Linear team key; null for pages. */
  repo: string | null;
  state: string;
};

export type RelatedContextStatus =
  | "ok"
  | "empty"
  | "not_connected"
  | "not_allowed"
  | "error";

export type RelatedContextSourceResult = {
  source: RelatedContextSource;
  status: RelatedContextStatus;
  detail?: string;
};

export type RelatedContextPayload = {
  template: SessionTemplateId;
  subject: string;
  keywords: string[];
  /** Kept for older events; new events always write "github". */
  source: "github";
  /** Overall status (ok when any source returned items). */
  status: RelatedContextStatus;
  detail?: string;
  /** Per-source outcome. Older events have only GitHub here. */
  sources: RelatedContextSourceResult[];
  items: RelatedContextItem[];
  fetched_at: string;
};

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "that",
  "this",
  "have",
  "has",
  "are",
  "was",
  "were",
  "will",
  "can",
  "our",
  "you",
  "your",
  "incident",
  "response",
  "architecture",
  "decision",
  "session",
  "about",
  "using",
]);

/** Keyword tokens for GitHub title search (simple, not semantic). */
export function extractSearchKeywords(subject: string): string[] {
  const raw = subject
    .toLowerCase()
    .split(/[^a-z0-9/+._-]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
  const unique = [...new Set(raw)];
  return unique.slice(0, 5);
}

function readStatus(value: unknown): RelatedContextStatus {
  return value === "ok" ||
    value === "empty" ||
    value === "not_connected" ||
    value === "not_allowed" ||
    value === "error"
    ? value
    : "empty";
}

export function deriveRelatedContext(
  events: Array<{ eventType: string; payload: Record<string, unknown> }>
): RelatedContextPayload | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.eventType !== "related_context") continue;
    const p = e.payload;
    return {
      template: p.template as SessionTemplateId,
      subject: typeof p.subject === "string" ? p.subject : "",
      keywords: Array.isArray(p.keywords)
        ? p.keywords.filter((k): k is string => typeof k === "string")
        : [],
      source: "github",
      status: readStatus(p.status),
      detail: typeof p.detail === "string" ? p.detail : undefined,
      sources: Array.isArray(p.sources)
        ? (p.sources as RelatedContextSourceResult[])
        : [
            {
              source: "github",
              status: readStatus(p.status),
              detail: typeof p.detail === "string" ? p.detail : undefined,
            },
          ],
      items: Array.isArray(p.items)
        ? (p.items as Array<Record<string, unknown>>).map((item) => ({
            source:
              item.source === "linear" || item.source === "notion"
                ? item.source
                : "github",
            kind:
              item.kind === "pull_request" || item.kind === "page"
                ? item.kind
                : "issue",
            id: (typeof item.id === "number" || typeof item.id === "string"
              ? item.id
              : "") as number | string,
            number: typeof item.number === "number" ? item.number : null,
            identifier:
              typeof item.identifier === "string" ? item.identifier : null,
            title: typeof item.title === "string" ? item.title : "",
            url: typeof item.url === "string" ? item.url : "",
            repo: typeof item.repo === "string" ? item.repo : null,
            state: typeof item.state === "string" ? item.state : "",
          }))
        : [],
      fetched_at:
        typeof p.fetched_at === "string"
          ? p.fetched_at
          : new Date(0).toISOString(),
    };
  }
  return null;
}
