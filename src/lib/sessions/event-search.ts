import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { ActorContext } from "@/lib/auth";
import { listSessionsForActor } from "@/lib/sessions/sessions";

/**
 * Read-only search over messages in sessions the caller can already list.
 * Matches payload.content only. Does not write events, read markers, or the audit CSV.
 */

export type ParsedEventSearch = {
  words: string[];
  from: string[];
  in: string[];
  before: string[];
  after: string[];
};

const FILTER = /^(from|in|before|after):(.*)$/i;

export const SEARCH_QUERY_LIMIT = 200;
export const SEARCH_RESULT_LIMIT = 50;

export function parseEventSearch(
  raw: string
): ParsedEventSearch | { error: string } {
  if (raw.length > SEARCH_QUERY_LIMIT) {
    return { error: `Search is limited to ${SEARCH_QUERY_LIMIT} characters` };
  }
  const words: string[] = [];
  const from: string[] = [];
  const titles: string[] = [];
  const before: string[] = [];
  const after: string[] = [];

  for (const token of raw.trim().split(/\s+/).filter(Boolean)) {
    const match = FILTER.exec(token);
    if (!match || !match[2]) {
      words.push(token);
      continue;
    }
    const key = match[1].toLowerCase();
    const value = match[2];
    if (key === "before" || key === "after") {
      if (!isUtcDay(value)) return { error: "Invalid date" };
      (key === "before" ? before : after).push(value);
      continue;
    }
    if (key === "from") from.push(value);
    else titles.push(value);
  }

  return { words, from, in: titles, before, after };
}

function isUtcDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** `!` is the escape character; `%`, `_`, `\` and `!` itself match literally. */
function likePattern(value: string) {
  return `%${value.replace(/[!%_\\]/g, (char) => `!${char}`)}%`;
}

function sqlRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: unknown }).rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

function snippet(content: string, words: string[]) {
  const text = content.replace(/\s+/g, " ").trim();
  const max = 160;
  if (text.length <= max) return text;
  const lower = text.toLowerCase();
  let at = 0;
  for (const word of words) {
    const found = lower.indexOf(word.toLowerCase());
    if (found >= 0) {
      at = found;
      break;
    }
  }
  const start = Math.max(0, at - 40);
  const end = Math.min(text.length, start + max);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

function authorLabel(name: string | null, eventType: string) {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  return eventType === "agent_message" ? "Agent" : "Member";
}

export type EventSearchHit = {
  eventId: string;
  sessionId: string;
  sessionTitle: string;
  author: string;
  createdAt: string;
  snippet: string;
};

export type EventSearchResult = {
  results: EventSearchHit[];
  /** True when more than SEARCH_RESULT_LIMIT events matched. */
  hasMore: boolean;
};

export async function searchVisibleEvents(
  actor: ActorContext,
  query: ParsedEventSearch
): Promise<EventSearchResult> {
  const none: EventSearchResult = { results: [], hasMore: false };
  const hasFilter =
    query.words.length > 0 ||
    query.from.length > 0 ||
    query.in.length > 0 ||
    query.before.length > 0 ||
    query.after.length > 0;
  if (!hasFilter) return none;

  const listed = await listSessionsForActor(actor);
  const sessionIds = (
    listed.sessions as Array<{ id?: string; access?: { source?: string } }>
  )
    .filter((session) => {
      const source = session.access?.source;
      return source === "member" || source === "team";
    })
    .map((session) => session.id)
    .filter((id): id is string => Boolean(id));
  if (sessionIds.length === 0) return none;

  const idList = sql.join(
    sessionIds.map((id) => sql`${id}::uuid`),
    sql`, `
  );
  const conditions = [
    sql`e.session_id in (${idList})`,
    sql`e.event_type in ('user_message', 'agent_message')`,
  ];
  for (const word of query.words) {
    conditions.push(
      sql`e.payload->>'content' ilike ${likePattern(word)} escape '!'`
    );
  }
  for (const name of query.from) {
    conditions.push(sql`u.name ilike ${likePattern(name)} escape '!'`);
  }
  for (const title of query.in) {
    conditions.push(sql`s.title ilike ${likePattern(title)} escape '!'`);
  }
  for (const day of query.before) {
    conditions.push(
      sql`e.created_at < ${`${day}T00:00:00.000Z`}::timestamptz`
    );
  }
  for (const day of query.after) {
    conditions.push(
      sql`e.created_at >= ${`${day}T00:00:00.000Z`}::timestamptz`
    );
  }
  const where = sql.join(conditions, sql` and `);

  const result = await db.execute<{
    id: string;
    session_id: string;
    title: string | null;
    actor_name: string | null;
    event_type: string;
    content: string | null;
    created_at: Date | string;
  }>(sql`
    select
      e.id,
      e.session_id,
      s.title,
      u.name as actor_name,
      e.event_type,
      e.payload->>'content' as content,
      e.created_at
    from session_events e
    join sessions s on s.id = e.session_id
    left join users u on u.id = e.actor_id
    where ${where}
    order by e.created_at desc, e.sequence_number desc
    limit ${SEARCH_RESULT_LIMIT + 1}
  `);

  const rows = sqlRows<{
    id: string;
    session_id: string;
    title: string | null;
    actor_name: string | null;
    event_type: string;
    content: string | null;
    created_at: Date | string;
  }>(result);
  const hasMore = rows.length > SEARCH_RESULT_LIMIT;
  const results = rows.slice(0, SEARCH_RESULT_LIMIT).map((row) => {
    const created =
      row.created_at instanceof Date
        ? row.created_at
        : new Date(row.created_at);
    return {
      eventId: row.id,
      sessionId: row.session_id,
      sessionTitle: row.title?.trim() || "Untitled session",
      author: authorLabel(row.actor_name, row.event_type),
      createdAt: Number.isNaN(created.getTime())
        ? ""
        : created.toISOString(),
      snippet: snippet(row.content ?? "", query.words),
    };
  });
  return { results, hasMore };
}
