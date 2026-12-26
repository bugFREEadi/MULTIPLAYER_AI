import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { connectedTools } from "@/db/schema";
import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { requireWorkspaceAdmin } from "@/lib/connectors/admin";
import { sendSlackNotification } from "@/lib/connectors/slack";
import { listOrgTools } from "@/lib/tool-mesh";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/org/tools/:id/test — send a Slack test message. */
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
    if (!tool || tool.toolName !== "slack") {
      throw new AuthError("Only Slack supports a test message", 404);
    }

    const result = await sendSlackNotification({
      orgId: org.id,
      kind: "test",
      sessionId: null,
      sessionTitle: null,
    });
    const tools = await listOrgTools(org.id);
    if (!result.sent) {
      const status =
        result.reason === "not_connected"
          ? 409
          : result.reason === "restricted"
            ? 403
            : result.reason === "rate_limited"
              ? 429
              : 502;
      return Response.json(
        { sent: false, reason: result.reason, error: result.detail ?? describe(result.reason), tools },
        { status }
      );
    }
    return Response.json({ sent: true, tools });
  } catch (error) {
    return jsonError(error);
  }
}

function describe(reason: string) {
  switch (reason) {
    case "not_connected":
      return "Slack is not connected";
    case "restricted":
      return "Slack is restricted in Tool Mesh, so nothing is sent";
    case "rate_limited":
      return "Slack asked us to slow down. Try again in a minute.";
    default:
      return "Slack did not accept the message";
  }
}
