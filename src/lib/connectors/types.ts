/**
 * Connector registry shared by the server and the settings page.
 * No I/O here. Every connector goes through the Tool Mesh permission model
 * (allowed / restricted / requires checkpoint); writes always need a checkpoint.
 */

export const CONNECTOR_NAMES = ["github", "linear", "slack", "notion"] as const;
export type ConnectorName = (typeof CONNECTOR_NAMES)[number];

export function isConnectorName(value: string): value is ConnectorName {
  return (CONNECTOR_NAMES as readonly string[]).includes(value);
}

export type ConnectorAuthKind = "oauth" | "webhook";

export type ConnectorDefinition = {
  name: ConnectorName;
  label: string;
  auth: ConnectorAuthKind;
  /** The only scopes ever requested. */
  scopes: string[];
  /** Read operations, run only when the tool is Allowed. */
  reads: string[];
  /** Write operations, always behind a checkpoint. */
  writes: string[];
  summary: string;
};

export const CONNECTORS: Record<ConnectorName, ConnectorDefinition> = {
  github: {
    name: "github",
    label: "GitHub",
    auth: "oauth",
    scopes: ["read:user"],
    reads: ["search_issues"],
    writes: [],
    summary: "Related issues and pull requests for incident and architecture sessions.",
  },
  linear: {
    name: "linear",
    label: "Linear",
    auth: "oauth",
    scopes: ["read", "issues:create"],
    reads: ["search_issues"],
    writes: ["create_issue"],
    summary:
      "Related issues for incident and architecture sessions. Creating an issue always waits for a checkpoint.",
  },
  slack: {
    name: "slack",
    label: "Slack",
    auth: "webhook",
    scopes: ["incoming-webhook"],
    reads: [],
    writes: ["post_notification"],
    summary:
      "Posts to one channel when a checkpoint is waiting or a handoff brief is ready. Never reads Slack.",
  },
  notion: {
    name: "notion",
    label: "Notion",
    auth: "oauth",
    scopes: ["read_content"],
    reads: ["search_pages"],
    writes: [],
    summary: "Searches pages shared with the integration for related context. Read only.",
  },
};

export type SlackSettings = {
  notify_checkpoint_waiting: boolean;
  notify_handoff_ready: boolean;
  /** Off by default: the message names no session. */
  include_session_title: boolean;
  channel_label: string | null;
};

export const DEFAULT_SLACK_SETTINGS: SlackSettings = {
  notify_checkpoint_waiting: true,
  notify_handoff_ready: true,
  include_session_title: false,
  channel_label: null,
};

export type LinearSettings = {
  /** Team key used when creating issues (first team if empty). */
  team_key: string | null;
};

export const DEFAULT_LINEAR_SETTINGS: LinearSettings = { team_key: null };

export function readSlackSettings(raw: unknown): SlackSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    notify_checkpoint_waiting:
      typeof s.notify_checkpoint_waiting === "boolean"
        ? s.notify_checkpoint_waiting
        : DEFAULT_SLACK_SETTINGS.notify_checkpoint_waiting,
    notify_handoff_ready:
      typeof s.notify_handoff_ready === "boolean"
        ? s.notify_handoff_ready
        : DEFAULT_SLACK_SETTINGS.notify_handoff_ready,
    include_session_title:
      typeof s.include_session_title === "boolean"
        ? s.include_session_title
        : DEFAULT_SLACK_SETTINGS.include_session_title,
    channel_label:
      typeof s.channel_label === "string" && s.channel_label.trim()
        ? s.channel_label.trim().slice(0, 80)
        : null,
  };
}

export function readLinearSettings(raw: unknown): LinearSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    team_key:
      typeof s.team_key === "string" && /^[A-Za-z0-9]{1,10}$/.test(s.team_key.trim())
        ? s.team_key.trim().toUpperCase()
        : null,
  };
}

/** Connection health as shown on the settings page. */
export type ConnectorHealth = "ok" | "rate_limited" | "error" | "revoked";

export function connectorHealth(state: {
  connected: boolean;
  revokedAt: string | null;
  rateLimitedUntil: string | null;
  lastErrorAt: string | null;
  now?: number;
}): ConnectorHealth | null {
  if (!state.connected) return null;
  if (state.revokedAt) return "revoked";
  const now = state.now ?? Date.now();
  if (state.rateLimitedUntil && new Date(state.rateLimitedUntil).getTime() > now) {
    return "rate_limited";
  }
  if (state.lastErrorAt && now - new Date(state.lastErrorAt).getTime() < 15 * 60 * 1000) {
    return "error";
  }
  return "ok";
}
