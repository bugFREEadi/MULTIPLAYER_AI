import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import {
  disconnectTool,
  isToolPermission,
  setToolPermission,
  listOrgTools,
} from "@/lib/tool-mesh";
import { requireWorkspaceAdmin } from "@/lib/connectors/admin";
import { updateConnectorSettings } from "@/lib/connectors/core";
import { readLinearSettings, readSlackSettings } from "@/lib/connectors/types";
import { db } from "@/db";
import { connectedTools } from "@/db/schema";
import { and, eq } from "drizzle-orm";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/org/tools/:id — set permission (allowed|restricted|requires_checkpoint)
 *   or, with { settings }, update connector settings (Owner/Admin).
 * DELETE — disconnect (clear encrypted credentials, status=disconnected)
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const { id: toolId } = await context.params;

    const body = (await request.json().catch(() => null)) as {
      permission?: unknown;
      agent_id?: unknown;
      settings?: unknown;
    } | null;

    if (body && body.settings !== undefined && body.permission === undefined) {
      await requireWorkspaceAdmin(user);
      if (!body.settings || typeof body.settings !== "object" || Array.isArray(body.settings)) {
        return Response.json({ error: "settings must be an object" }, { status: 400 });
      }
      const [tool] = await db
        .select()
        .from(connectedTools)
        .where(and(eq(connectedTools.id, toolId), eq(connectedTools.orgId, orgId)))
        .limit(1);
      if (!tool) throw new AuthError("Tool not found", 404);
      const settings =
        tool.toolName === "slack"
          ? readSlackSettings(body.settings)
          : tool.toolName === "linear"
            ? readLinearSettings(body.settings)
            : {};
      await updateConnectorSettings({ orgId, toolId, settings });
      const tools = await listOrgTools(orgId);
      return Response.json({ tools });
    }

    if (
      !body ||
      typeof body.permission !== "string" ||
      !isToolPermission(body.permission)
    ) {
      return Response.json(
        {
          error:
            'permission must be "allowed", "restricted", or "requires_checkpoint"',
        },
        { status: 400 }
      );
    }

    let agentId: string | null = null;
    if (body.agent_id !== undefined && body.agent_id !== null) {
      if (typeof body.agent_id !== "string") {
        return Response.json(
          { error: "agent_id must be a string or null" },
          { status: 400 }
        );
      }
      agentId = body.agent_id;
    }

    await setToolPermission({
      orgId: orgId,
      toolId,
      permission: body.permission,
      agentId,
    });
    const tools = await listOrgTools(orgId);
    return Response.json({ tools });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const { id: toolId } = await context.params;
    await disconnectTool({ orgId: orgId, toolId });
    const tools = await listOrgTools(orgId);
    return Response.json({ tools });
  } catch (error) {
    return jsonError(error);
  }
}
