import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { requireWorkspaceAdmin } from "@/lib/connectors/admin";
import { ConnectorError, storeDemoConnection } from "@/lib/connectors/core";
import { connectSlackWebhook } from "@/lib/connectors/slack";
import { isConnectorName } from "@/lib/connectors/types";
import { isMockAiEnabled } from "@/lib/mock-ai";
import { listOrgTools } from "@/lib/tool-mesh";
import { db } from "@/db";
import { connectedTools } from "@/db/schema";
import { and, eq } from "drizzle-orm";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/org/tools/:id/connection
 * Body: { mode: "demo" } (mock mode only) or
 *       { mode: "webhook", webhook_url, channel_label? } (Slack).
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { org } = await requireWorkspaceAdmin(user);
    const { id: toolId } = await context.params;

    const [tool] = await db
      .select()
      .from(connectedTools)
      .where(and(eq(connectedTools.id, toolId), eq(connectedTools.orgId, org.id)))
      .limit(1);
    if (!tool || !isConnectorName(tool.toolName)) {
      throw new AuthError("Tool not found", 404);
    }

    const body = (await request.json().catch(() => null)) as {
      mode?: unknown;
      webhook_url?: unknown;
      channel_label?: unknown;
    } | null;

    if (body?.mode === "demo") {
      if (!isMockAiEnabled()) {
        throw new AuthError("Demo connections are only available in demo mode", 400);
      }
      if (tool.toolName === "slack") {
        throw new AuthError("Slack connects with an incoming webhook URL", 400);
      }
      await storeDemoConnection(org.id, tool.toolName);
    } else if (body?.mode === "webhook") {
      if (tool.toolName !== "slack") {
        throw new AuthError("Only Slack connects with a webhook", 400);
      }
      if (typeof body.webhook_url !== "string") {
        throw new AuthError("Enter the incoming webhook URL", 400);
      }
      await connectSlackWebhook({
        orgId: org.id,
        webhookUrl: body.webhook_url,
        channelLabel:
          typeof body.channel_label === "string" && body.channel_label.trim()
            ? body.channel_label.trim().slice(0, 80)
            : null,
      });
    } else {
      throw new AuthError('mode must be "demo" or "webhook"', 400);
    }

    const tools = await listOrgTools(org.id);
    return Response.json({ tools }, { status: 201 });
  } catch (error) {
    if (error instanceof ConnectorError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return jsonError(error);
  }
}
