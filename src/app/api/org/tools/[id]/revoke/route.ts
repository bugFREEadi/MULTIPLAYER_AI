import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { connectedTools } from "@/db/schema";
import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { requireWorkspaceAdmin } from "@/lib/connectors/admin";
import { getConnection } from "@/lib/connectors/core";
import { revokeAtProvider } from "@/lib/connectors/oauth";
import { isConnectorName } from "@/lib/connectors/types";
import { disconnectTool, listOrgTools } from "@/lib/tool-mesh";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/org/tools/:id/revoke — revoke at the provider where possible,
 * then clear the credentials locally. Settings and permissions stay.
 */
export async function POST(_request: Request, context: RouteContext) {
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

    let revokedAtProvider = false;
    const connection = await getConnection(org.id, tool.toolName);
    if (
      connection &&
      !connection.demo &&
      (tool.toolName === "linear" || tool.toolName === "notion") &&
      typeof connection.auth.access_token === "string"
    ) {
      revokedAtProvider = await revokeAtProvider(tool.toolName, connection.auth.access_token);
    }

    await disconnectTool({ orgId: org.id, toolId });
    await db
      .update(connectedTools)
      .set({ revokedAt: new Date(), grantedScopes: null })
      .where(eq(connectedTools.id, toolId));

    const tools = await listOrgTools(org.id);
    return Response.json({ tools, revokedAtProvider });
  } catch (error) {
    return jsonError(error);
  }
}
