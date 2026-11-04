import "server-only";

/**
 * Slack connector: outbound notifications only, to the one channel the
 * incoming webhook was created for. Never reads Slack. The default message
 * names no session; it always carries a link.
 */
import {
  ConnectorError,
  connectorRequest,
  getConnection,
  isAllowedWebhookUrl,
  storeConnection,
} from "@/lib/connectors/core";
import { readSlackSettings } from "@/lib/connectors/types";
import { getToolPermissionForName } from "@/lib/tool-mesh";

export type SlackNotificationKind = "checkpoint_waiting" | "handoff_ready" | "test";

function appBaseUrl() {
  return (
    process.env.APP_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

export async function connectSlackWebhook(opts: {
  orgId: string;
  webhookUrl: string;
  channelLabel: string | null;
}) {
  const url = opts.webhookUrl.trim();
  if (!isAllowedWebhookUrl(url)) {
    throw new ConnectorError(
      "invalid",
      "Enter the incoming webhook URL Slack gave you (it starts with https://hooks.slack.com/)."
    );
  }
  const tool = await storeConnection({
    orgId: opts.orgId,
    name: "slack",
    auth: { webhook_url: url, account_label: opts.channelLabel ?? "Slack channel" },
    grantedScopes: ["incoming-webhook"],
  });
  return tool;
}

export function buildSlackText(opts: {
  kind: SlackNotificationKind;
  sessionTitle: string | null;
  includeTitle: boolean;
  link: string;
}): string {
  const about =
    opts.includeTitle && opts.sessionTitle?.trim()
      ? ` in “${opts.sessionTitle.trim().slice(0, 80)}”`
      : "";
  switch (opts.kind) {
    case "checkpoint_waiting":
      return `A checkpoint is waiting for a decision${about}. <${opts.link}|Open the session>`;
    case "handoff_ready":
      return `A handoff brief is ready${about}. <${opts.link}|Open the session>`;
    case "test":
      return `Notifications from your workspace will arrive here. <${opts.link}|Open the workspace>`;
  }
}

export type SlackSendResult =
  | { sent: true }
  | { sent: false; reason: "not_connected" | "restricted" | "muted" | ConnectorError["kind"]; detail?: string };

/**
 * Send one notification. Never throws: failures are recorded on the tool row
 * and reported in the result so callers (checkpoints, handoffs) keep going.
 */
export async function sendSlackNotification(opts: {
  orgId: string;
  kind: SlackNotificationKind;
  sessionId: string | null;
  sessionTitle: string | null;
}): Promise<SlackSendResult> {
  const connection = await getConnection(opts.orgId, "slack");
  if (!connection) return { sent: false, reason: "not_connected" };

  const { permission } = await getToolPermissionForName(opts.orgId, "slack");
  if (permission === "restricted") return { sent: false, reason: "restricted" };

  const settings = readSlackSettings(connection.settings);
  if (opts.kind === "checkpoint_waiting" && !settings.notify_checkpoint_waiting) {
    return { sent: false, reason: "muted" };
  }
  if (opts.kind === "handoff_ready" && !settings.notify_handoff_ready) {
    return { sent: false, reason: "muted" };
  }

  const webhook = typeof connection.auth.webhook_url === "string" ? connection.auth.webhook_url : null;
  if (!webhook || !isAllowedWebhookUrl(webhook)) {
    return { sent: false, reason: "invalid", detail: "The webhook URL is missing" };
  }

  const link = opts.sessionId
    ? `${appBaseUrl()}/sessions/${opts.sessionId}`
    : `${appBaseUrl()}/sessions`;
  const text = buildSlackText({
    kind: opts.kind,
    sessionTitle: opts.sessionTitle,
    includeTitle: settings.include_session_title,
    link,
  });

  try {
    await connectorRequest(connection, webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      timeoutMs: 5000,
    });
    return { sent: true };
  } catch (error) {
    if (error instanceof ConnectorError) {
      return { sent: false, reason: error.kind, detail: error.message };
    }
    return {
      sent: false,
      reason: "network",
      detail: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
