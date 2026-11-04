import "server-only";

/**
 * Linear connector: read issues for related context, create an issue
 * (callers must hold an approved checkpoint before calling createLinearIssue).
 * Live calls go to the GraphQL API; demo connections replay recorded fixtures.
 */
import linearFixtures from "@/lib/connectors/fixtures/linear.json";
import {
  ConnectorError,
  connectorRequest,
  requireConnection,
  type ConnectorConnection,
} from "@/lib/connectors/core";
import { readLinearSettings } from "@/lib/connectors/types";
import type { RelatedContextItem } from "@/lib/context-spine-shared";

const LINEAR_GRAPHQL = "https://api.linear.app/graphql";

type LinearIssueNode = {
  id: string;
  identifier: string;
  title: string;
  url: string;
  state?: { name?: string | null } | null;
  team?: { key?: string | null } | null;
};

type SearchResponse = { data?: { searchIssues?: { nodes?: LinearIssueNode[] } } };
type TeamsResponse = {
  data?: { teams?: { nodes?: Array<{ id: string; key: string; name: string }> } };
};
type CreateResponse = {
  data?: {
    issueCreate?: {
      success?: boolean;
      issue?: { id: string; identifier: string; title: string; url: string };
    };
  };
  errors?: Array<{ message?: string }>;
};

async function graphql<T>(
  connection: ConnectorConnection,
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const token = typeof connection.auth.access_token === "string" ? connection.auth.access_token : null;
  if (!token) throw new ConnectorError("invalid", "Linear connection has no token");
  const res = await connectorRequest(connection, LINEAR_GRAPHQL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  return (await res.json()) as T;
}

function toItem(node: LinearIssueNode): RelatedContextItem {
  return {
    source: "linear",
    kind: "issue",
    id: node.id,
    number: null,
    identifier: node.identifier,
    title: node.title,
    url: node.url,
    repo: node.team?.key ?? null,
    state: node.state?.name ?? "unknown",
  };
}

function matchesAny(title: string, keywords: string[]) {
  const t = title.toLowerCase();
  return keywords.some((k) => t.includes(k.toLowerCase()));
}

export async function searchLinearIssues(opts: {
  orgId: string;
  keywords: string[];
  limit?: number;
}): Promise<RelatedContextItem[]> {
  const connection = await requireConnection(opts.orgId, "linear");
  const limit = opts.limit ?? 8;
  if (opts.keywords.length === 0) return [];

  if (connection.demo) {
    const nodes = (linearFixtures.searchIssues as SearchResponse).data?.searchIssues?.nodes ?? [];
    return nodes.filter((n) => matchesAny(n.title, opts.keywords)).slice(0, limit).map(toItem);
  }

  const json = await graphql<SearchResponse>(
    connection,
    `query Search($term: String!, $first: Int!) {
      searchIssues(term: $term, first: $first) {
        nodes { id identifier title url state { name } team { key } }
      }
    }`,
    { term: opts.keywords.slice(0, 3).join(" "), first: limit }
  );
  const nodes = json.data?.searchIssues?.nodes ?? [];
  const filtered = nodes.filter((n) => matchesAny(n.title, opts.keywords));
  return (filtered.length > 0 ? filtered : nodes).slice(0, limit).map(toItem);
}

export type CreatedLinearIssue = {
  id: string;
  identifier: string;
  title: string;
  url: string;
};

/** Only call after the checkpoint for this write has been approved. */
export async function createLinearIssue(opts: {
  orgId: string;
  title: string;
  description: string;
}): Promise<CreatedLinearIssue> {
  const connection = await requireConnection(opts.orgId, "linear");
  const title = opts.title.trim().slice(0, 200);
  const description = opts.description.trim().slice(0, 4000);
  if (!title) throw new ConnectorError("invalid", "An issue needs a title");

  if (connection.demo) {
    const fixture = (linearFixtures.issueCreate as CreateResponse).data?.issueCreate?.issue;
    if (!fixture) throw new ConnectorError("invalid", "Demo fixture is missing");
    return { ...fixture, title };
  }

  const settings = readLinearSettings(connection.settings);
  const teams = await graphql<TeamsResponse>(
    connection,
    `query Teams { teams(first: 50) { nodes { id key name } } }`,
    {}
  );
  const nodes = teams.data?.teams?.nodes ?? [];
  const team =
    (settings.team_key && nodes.find((t) => t.key.toUpperCase() === settings.team_key)) ||
    nodes[0];
  if (!team) throw new ConnectorError("invalid", "No Linear team is available to this connection");

  const created = await graphql<CreateResponse>(
    connection,
    `mutation Create($input: IssueCreateInput!) {
      issueCreate(input: $input) { success issue { id identifier title url } }
    }`,
    { input: { teamId: team.id, title, description } }
  );
  const issue = created.data?.issueCreate?.issue;
  if (!created.data?.issueCreate?.success || !issue) {
    throw new ConnectorError(
      "http",
      created.errors?.[0]?.message ?? "Linear did not create the issue"
    );
  }
  return issue;
}
