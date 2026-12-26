/** Shared between the Ask page (client) and the Ask library (server). */
export const ASK_QUESTION_LIMIT = 300;

export type AskSource = {
  n: number;
  kind: "message" | "handoff" | "fact";
  sessionId: string | null;
  sessionTitle: string;
  eventId: string | null;
  author: string;
  date: string | null;
  /** Raw text, trimmed to a window. Rendered through MessageText only. */
  excerpt: string;
  href: string | null;
  rank: number;
};

export type AskResult = {
  question: string;
  mode: "demo" | "live";
  /** Present only with a live model and only when every sentence is cited. */
  answer: string | null;
  note: string | null;
  sources: AskSource[];
  cost: { inputTokens: number; outputTokens: number; costUsd: string } | null;
};
