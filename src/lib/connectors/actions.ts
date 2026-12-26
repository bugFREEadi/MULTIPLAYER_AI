import "server-only";

/**
 * Connector writes. A request raises a checkpoint through the Tool Mesh
 * (restricted → refused; otherwise always a checkpoint). The action runs
 * only from resolveCheckpoint after approval.
 */
import { AuthError } from "@/lib/auth-error";
import { ConnectorError, getConnection } from "@/lib/connectors/core";
import { createLinearIssue } from "@/lib/connectors/linear";
import { CONNECTORS } from "@/lib/connectors/types";
import { authorizeToolInvocation, getToolPermissionForName } from "@/lib/tool-mesh";
import type { SessionEventRow } from "@/lib/sessions/events";

export type LinearIssueRequest = {
  tool: "linear";
  action: "create_issue";
  title: string;
  description: string;
  requested_by: string;
};

export async function requestLinearIssue(opts: {
  orgId: string;
  sessionId: string;
  actorId: string;
  title: string;
  description: string;
}): Promise<{ checkpoint: SessionEventRow }> {
  const title = opts.title.trim();
  if (title.length < 3 || title.length > 200) {
    throw new AuthError("Give the issue a title between 3 and 200 characters", 400);
  }
  const description = opts.description.trim().slice(0, 4000);

  const { tool, permission } = await getToolPermissionForName(opts.orgId, "linear");
  if (!tool || permission === "restricted") {
    throw new AuthError("Linear is restricted for this workspace", 403);
  }
  const connection = await getConnection(opts.orgId, "linear");
  if (!connection) {
    throw new AuthError("Connect Linear in Settings → Tools first", 409);
  }

  const action: LinearIssueRequest = {
    tool: "linear",
    action: "create_issue",
    title,
    description,
    requested_by: opts.actorId,
  };
  const authz = await authorizeToolInvocation({
    orgId: opts.orgId,
    sessionId: opts.sessionId,
    toolName: "linear",
    actorId: opts.actorId,
    agentId: null,
    write: true,
    detail: { connector_action: action, write: true },
  });
  if (authz.decision === "block") {
    throw new AuthError(authz.reason, 403);
  }
  if (authz.decision !== "checkpoint") {
    // Writes always go through a checkpoint; treat anything else as a bug.
    throw new AuthError("Connector writes need a checkpoint", 500);
  }
  return { checkpoint: authz.checkpoint };
}

/** Executes an approved action. Never throws; failures land in `result`. */
export async function runConnectorAction(opts: {
  orgId: string;
  action: Record<string, unknown>;
}): Promise<{ args: Record<string, unknown>; result: Record<string, unknown> }> {
  const a = opts.action;
  if (a.tool === "linear" && a.action === "create_issue") {
    const args = {
      action: "create_issue",
      title: typeof a.title === "string" ? a.title : "",
      description: typeof a.description === "string" ? a.description : "",
    };
    try {
      const issue = await createLinearIssue({
        orgId: opts.orgId,
        title: args.title,
        description: args.description,
      });
      return {
        args,
        result: {
          ok: true,
          tool: "linear",
          issue: {
            identifier: issue.identifier,
            title: issue.title,
            url: issue.url,
          },
        },
      };
    } catch (error) {
      const message =
        error instanceof ConnectorError
          ? error.message
          : `${CONNECTORS.linear.label} request failed`;
      return { args, result: { ok: false, tool: "linear", error: message } };
    }
  }
  return {
    args: {},
    result: { ok: false, error: "Unknown connector action" },
  };
}
