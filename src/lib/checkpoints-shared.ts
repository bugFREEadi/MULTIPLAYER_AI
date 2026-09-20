/**
 * Client-safe checkpoint keyword helpers (no DB / server imports).
 */

/** Default eng/ops risk keywords for new keyword policies (UI seed). */
export const DEFAULT_ENG_OPS_KEYWORDS = [
  "deploy",
  "production",
  "delete",
  "drop table",
  "rm -rf",
  "force push",
  "secret",
  "api key",
  "password",
  "PII",
  "customer data",
  "send email",
  "wire transfer",
  "refund",
  "sudo",
] as const;

/**
 * Supports legacy `trigger_config.keyword` (string) and
 * `trigger_config.keywords` (string[]) — both are matched.
 */
export function keywordList(config: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (Array.isArray(config.keywords)) {
    for (const k of config.keywords) {
      if (typeof k === "string" && k.trim()) out.push(k.trim());
    }
  }
  if (typeof config.keyword === "string" && config.keyword.trim()) {
    out.push(config.keyword.trim());
  }
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const k of out) {
    const key = k.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(k);
  }
  return deduped;
}
