import { generateText } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { ActorContext } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { assertOrgBudgetAllowsNewWork } from "@/lib/budget";
import { isMockAiEnabled } from "@/lib/mock-ai";
import { getActiveWorkspace } from "@/lib/org/workspace";
import { usageWithCost } from "@/lib/pricing";
import { getRedisPublisher } from "@/lib/realtime";
import { listSessionsForActor } from "@/lib/sessions/sessions";
import { ASK_QUESTION_LIMIT, type AskResult, type AskSource } from "@/lib/ask/types";

export { ASK_QUESTION_LIMIT };
export type { AskResult, AskSource };

/**
 * Ask: retrieval over what the caller can already read, with citations.
 *
 * Sources
 * - user and agent messages, and handoff briefs, in sessions the caller can
 *   open with a seat or team visibility (same list as search and Activity);
 * - CURATED memory facts in the active workspace: company/team scope,
 *   project scope for those same sessions, personal scope for the caller only.
 *   Pending and rejected facts are never read.
 *
 * Access comes from listSessionsForActor; no access rule is re-stated in SQL.
 * Read-only: no writes to any table.
 *
 * In mock mode the response is results only, labelled "Demo response".
 * With a live model one call runs over the retrieved passages; every
 * sentence of the answer must cite [n]. If any sentence does not, the answer
 * is dropped and only results are returned.
 */

export const ASK_RESULT_LIMIT = 12;
export const ASK_FACT_LIMIT = 5;
export const ASK_RATE_LIMIT_PER_MINUTE = 20;

export function parseAskQuestion(
  raw: string
): { question: string; words: string[] } | { error: string } {
  const question = raw.replace(/\s+/g, " ").trim();
  if (question.length < 3) {
    return { error: "Ask a question of at least 3 characters" };
  }
  if (question.length > ASK_QUESTION_LIMIT) {
    return { error: `Questions are limited to ${ASK_QUESTION_LIMIT} characters` };
  }
  const seen = new Set<string>();
  const words: string[] = [];
  for (const token of question.toLowerCase().split(/[^\p{L}\p{N}_-]+/u)) {
    if (token.length < 2 || STOP_WORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    words.push(token);
    if (words.length >= 12) break;
  }
  if (words.length === 0) {
    return { error: "Add a word to look for" };
  }
  return { question, words };
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "did", "do",
  "does", "for", "from", "had", "has", "have", "how", "i", "if", "in", "into",
  "is", "it", "its", "of", "on", "or", "our", "should", "that", "the", "their",
  "them", "then", "there", "these", "they", "this", "to", "was", "we", "were",
  "what", "when", "where", "which", "who", "why", "will", "with", "would",
  "you", "your",
]);

/** `!` is the escape character; `%`, `_`, `\` and `!` itself match literally. */
function likePattern(value: string) {
  return `%${value.replace(/[!%_\\]/g, (char) => `!${char}`)}%`;
}

function sqlRows<T>(result: unknown): T[] {
  if (!result) return [];
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: unknown }).rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

function iso(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function excerptOf(text: string, words: string[], max = 220) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const lower = flat.toLowerCase();
  let at = -1;
  for (const word of words) {
    const found = lower.indexOf(word);
    if (found >= 0 && (at < 0 || found < at)) at = found;
  }
  const start = Math.max(0, (at < 0 ? 0 : at) - 60);
  const end = Math.min(flat.length, start + max);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}

function countHits(text: string, words: string[]) {
  const lower = text.toLowerCase();
  let n = 0;
  for (const word of words) if (lower.includes(word)) n += 1;
  return n;
}

// ---------------------------------------------------------------------------
// Per-user rate limit: fixed one-minute window. Redis when reachable, else an
// in-process map (good enough for one dev server).
// ---------------------------------------------------------------------------

const localWindows = new Map<string, { bucket: number; count: number }>();

async function assertAskRateLimit(userId: string) {
  const bucket = Math.floor(Date.now() / 60000);
  const key = `ask:rate:${userId}:${bucket}`;
  let count: number | null = null;
  try {
    const redis = getRedisPublisher();
    count = await redis.incr(key);
    if (count === 1) await redis.expire(key, 90);
  } catch {
    const entry = localWindows.get(userId);
    if (entry && entry.bucket === bucket) {
      entry.count += 1;
      count = entry.count;
    } else {
      localWindows.set(userId, { bucket, count: 1 });
      count = 1;
    }
  }
  if (count !== null && count > ASK_RATE_LIMIT_PER_MINUTE) {
    throw new AuthError(
      "You have asked a lot in the last minute. Try again shortly.",
      429
    );
  }
}

// ---------------------------------------------------------------------------
// Retrieval
// ---------------------------------------------------------------------------

type ListedSession = {
  id: string;
  title: string | null;
  access?: { source?: string };
};

async function retrieve(
  actor: ActorContext,
  words: string[]
): Promise<{ sources: AskSource[]; orgId: string }> {
  const { org } = await getActiveWorkspace(actor.user);
  const listed = await listSessionsForActor(actor);
  const sessions = (listed.sessions as ListedSession[]).filter((s) => {
    const source = s.access?.source;
    return source === "member" || source === "team";
  });
  const titleById = new Map(
    sessions.map((s) => [s.id, s.title?.trim() || "Untitled session"] as const)
  );
  // Curated memory is workspace knowledge and is searched even with no seats;
  // session text needs at least one readable session.
  const idList = sql.join(
    sessions.map((s) => sql`${s.id}::uuid`),
    sql`, `
  );
  const hasSessions = sessions.length > 0;
  const userId = actor.user.id;

  // Message text or handoff summary, matching any word.
  const eventText = sql`coalesce(e.payload->>'content', e.payload->>'summary', '')`;
  const anyWord = sql.join(
    words.map((w) => sql`${eventText} ilike ${likePattern(w)} escape '!'`),
    sql` or `
  );
  const hitCount = sql.join(
    words.map(
      (w) => sql`(case when ${eventText} ilike ${likePattern(w)} escape '!' then 1 else 0 end)`
    ),
    sql` + `
  );

  const [eventResult, factResult] = await Promise.all([
    hasSessions ? db.execute<{
      id: string;
      session_id: string;
      event_type: string;
      actor_name: string | null;
      text: string;
      created_at: Date | string | null;
      hits: number;
    }>(sql`
      select
        e.id,
        e.session_id,
        e.event_type,
        u.name as actor_name,
        ${eventText} as text,
        e.created_at,
        (${hitCount}) as hits
      from session_events e
      left join users u on u.id = e.actor_id
      where e.session_id in (${idList})
        and e.event_type in ('user_message', 'agent_message', 'handoff_brief')
        and (${anyWord})
      order by hits desc, e.created_at desc
      limit ${ASK_RESULT_LIMIT}
    `) : Promise.resolve(null),
    db.execute<{
      id: string;
      fact: string;
      scope: string;
      source_session_id: string | null;
      source_event_seq: number | null;
      created_at: Date | string | null;
    }>(sql`
      select f.id, f.fact, f.scope, f.source_session_id, f.source_event_seq, f.created_at
      from memory_facts f
      where f.org_id = ${org.id}::uuid
        and f.status = 'curated'
        and (
          (f.scope in ('company', 'team') and f.scope_id = ${org.id}::uuid)
          ${hasSessions ? sql`or (f.scope = 'project' and f.scope_id in (${idList}))` : sql``}
          or (f.scope = 'personal' and f.scope_id = ${userId}::uuid)
        )
        and (${sql.join(
          words.map((w) => sql`f.fact ilike ${likePattern(w)} escape '!'`),
          sql` or `
        )})
      order by f.created_at desc
      limit ${ASK_FACT_LIMIT * 4}
    `),
  ]);

  const sources: AskSource[] = [];

  for (const row of sqlRows<{
    id: string;
    session_id: string;
    event_type: string;
    actor_name: string | null;
    text: string;
    created_at: Date | string | null;
    hits: number;
  }>(eventResult)) {
    const isHandoff = row.event_type === "handoff_brief";
    sources.push({
      n: 0,
      kind: isHandoff ? "handoff" : "message",
      sessionId: row.session_id,
      sessionTitle: titleById.get(row.session_id) ?? "Untitled session",
      eventId: row.id,
      author: isHandoff
        ? "Handoff brief"
        : row.actor_name?.trim() ||
          (row.event_type === "agent_message" ? "Agent" : "Member"),
      date: iso(row.created_at),
      excerpt: excerptOf(row.text, words),
      href: `/sessions/${row.session_id}#event-${row.id}`,
      rank: Number(row.hits),
    });
  }

  // Facts: rank by lexical overlap, keep the best few. Mock embeddings are
  // lexical too, so this is the same quality bar as the memory retriever.
  const facts = sqlRows<{
    id: string;
    fact: string;
    scope: string;
    source_session_id: string | null;
    source_event_seq: number | null;
    created_at: Date | string | null;
  }>(factResult)
    .map((row) => ({ row, hits: countHits(row.fact, words) }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, ASK_FACT_LIMIT);
  for (const { row, hits } of facts) {
    const sessionKnown = row.source_session_id
      ? titleById.has(row.source_session_id)
      : false;
    sources.push({
      n: 0,
      kind: "fact",
      sessionId: sessionKnown ? row.source_session_id : null,
      sessionTitle: sessionKnown
        ? titleById.get(row.source_session_id!)!
        : "Team memory",
      eventId: null,
      author: `Curated fact · ${row.scope}`,
      date: iso(row.created_at),
      excerpt: excerptOf(row.fact, words),
      href: sessionKnown ? `/sessions/${row.source_session_id}` : null,
      rank: hits,
    });
  }

  sources.sort(
    (a, b) => b.rank - a.rank || (b.date ?? "").localeCompare(a.date ?? "")
  );
  sources.forEach((s, i) => {
    s.n = i + 1;
  });
  return { sources, orgId: org.id };
}

// ---------------------------------------------------------------------------
// Live answer (never in mock mode)
// ---------------------------------------------------------------------------

const ANSWER_SYSTEM = [
  "You answer questions using only the numbered passages provided.",
  "Write short plain sentences. End every sentence with a citation like [2].",
  "If the passages do not answer the question, reply with exactly: NO_ANSWER",
].join(" ");

function splitSentences(text: string) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?\]])\s+(?=[A-Z0-9"'(\[])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Every sentence must end with one or more [n] that exist in sources. */
export function answerIsFullyCited(answer: string, sourceCount: number) {
  const sentences = splitSentences(answer);
  if (sentences.length === 0) return false;
  for (const sentence of sentences) {
    const tail = sentence.match(/((?:\s*\[\d+\])+)[.!?]?$/);
    if (!tail) return false;
    const numbers = [...tail[1].matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
    if (numbers.length === 0) return false;
    if (numbers.some((n) => n < 1 || n > sourceCount)) return false;
  }
  return true;
}

async function liveAnswer(question: string, sources: AskSource[]) {
  const apiKey =
    process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN;
  if (!apiKey) {
    throw new AuthError("A live model is not configured.", 503);
  }
  const anthropic = createAnthropic({
    apiKey,
    baseURL:
      process.env.MULTIPLAYER_AI_ANTHROPIC_BASE_URL ||
      "https://api.anthropic.com/v1",
  });
  const passages = sources
    .map((s) => `[${s.n}] (${s.sessionTitle}, ${s.date ?? "undated"}) ${s.excerpt}`)
    .join("\n\n");
  const result = await generateText({
    model: anthropic(process.env.ANTHROPIC_MODEL || "claude-sonnet-5"),
    system: ANSWER_SYSTEM,
    messages: [
      { role: "user", content: `Question: ${question}\n\nPassages:\n${passages}` },
    ],
  });
  const { tokenUsage, costUsd } = usageWithCost(
    result.usage.inputTokens ?? 0,
    result.usage.outputTokens ?? 0
  );
  const text = result.text.trim();
  const answer =
    text && text !== "NO_ANSWER" && answerIsFullyCited(text, sources.length)
      ? text
      : null;
  return {
    answer,
    uncited: Boolean(text && text !== "NO_ANSWER" && !answer),
    cost: { ...tokenUsage, costUsd },
  };
}

// ---------------------------------------------------------------------------

export async function askAcrossSessions(
  actor: ActorContext,
  parsed: { question: string; words: string[] }
): Promise<AskResult> {
  await assertAskRateLimit(actor.user.id);
  const { sources, orgId } = await retrieve(actor, parsed.words);

  if (isMockAiEnabled()) {
    return {
      question: parsed.question,
      mode: "demo",
      answer: null,
      note: "Answer summaries need a live model.",
      sources,
      cost: null,
    };
  }

  if (sources.length === 0) {
    return {
      question: parsed.question,
      mode: "live",
      answer: null,
      note: "Nothing in your sessions matches that question.",
      sources,
      cost: null,
    };
  }

  // Live calls spend money: respect the org soft-lock first.
  await assertOrgBudgetAllowsNewWork(orgId);
  const live = await liveAnswer(parsed.question, sources);
  // Spend is reported to the caller. Persisting it against the org budget
  // needs a place to live outside session_events; see SLACK_PARITY_PROGRESS.md.
  return {
    question: parsed.question,
    mode: "live",
    answer: live.answer,
    note: live.answer
      ? null
      : live.uncited
        ? "The summary could not be checked against its sources, so only the results are shown."
        : "The passages did not answer the question, so only the results are shown.",
    sources,
    cost: live.cost,
  };
}
