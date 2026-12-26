import "server-only";

/**
 * Notion connector: read-only search of pages shared with the integration.
 * Live calls go to POST /v1/search; demo connections replay recorded fixtures.
 */
import notionFixtures from "@/lib/connectors/fixtures/notion.json";
import {
  ConnectorError,
  connectorRequest,
  requireConnection,
} from "@/lib/connectors/core";
import type { RelatedContextItem } from "@/lib/context-spine-shared";

const NOTION_SEARCH = "https://api.notion.com/v1/search";
const NOTION_VERSION = "2022-06-28";

type NotionPage = {
  object: string;
  id: string;
  url: string;
  last_edited_time?: string;
  properties?: Record<
    string,
    { type?: string; title?: Array<{ plain_text?: string }> } | undefined
  >;
};

type SearchResponse = { results?: NotionPage[] };

function pageTitle(page: NotionPage): string {
  for (const prop of Object.values(page.properties ?? {})) {
    if (prop?.type === "title" && Array.isArray(prop.title)) {
      const text = prop.title.map((t) => t.plain_text ?? "").join("").trim();
      if (text) return text;
    }
  }
  return "Untitled page";
}

function toItem(page: NotionPage): RelatedContextItem {
  return {
    source: "notion",
    kind: "page",
    id: page.id,
    number: null,
    identifier: null,
    title: pageTitle(page),
    url: page.url,
    repo: null,
    state: page.last_edited_time ? `edited ${page.last_edited_time.slice(0, 10)}` : "page",
  };
}

function matchesAny(title: string, keywords: string[]) {
  const t = title.toLowerCase();
  return keywords.some((k) => t.includes(k.toLowerCase()));
}

export async function searchNotionPages(opts: {
  orgId: string;
  keywords: string[];
  limit?: number;
}): Promise<RelatedContextItem[]> {
  const connection = await requireConnection(opts.orgId, "notion");
  const limit = opts.limit ?? 8;
  if (opts.keywords.length === 0) return [];

  if (connection.demo) {
    const results = (notionFixtures.search as SearchResponse).results ?? [];
    return results
      .filter((p) => p.object === "page" && matchesAny(pageTitle(p), opts.keywords))
      .slice(0, limit)
      .map(toItem);
  }

  const token = typeof connection.auth.access_token === "string" ? connection.auth.access_token : null;
  if (!token) throw new ConnectorError("invalid", "Notion connection has no token");
  const res = await connectorRequest(connection, NOTION_SEARCH, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
    },
    body: JSON.stringify({
      query: opts.keywords.slice(0, 3).join(" "),
      filter: { property: "object", value: "page" },
      page_size: limit,
    }),
  });
  const json = (await res.json()) as SearchResponse;
  const pages = (json.results ?? []).filter((p) => p.object === "page");
  const filtered = pages.filter((p) => matchesAny(pageTitle(p), opts.keywords));
  return (filtered.length > 0 ? filtered : pages).slice(0, limit).map(toItem);
}
