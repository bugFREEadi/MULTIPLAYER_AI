import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import {
  ensureOrgTool,
  isSupportedToolName,
  listOrgTools,
  SUPPORTED_TOOLS,
} from "@/lib/tool-mesh";
import { githubOAuthConfigured } from "@/lib/github-oauth";
import { oauthConfigured } from "@/lib/connectors/oauth";
import { CONNECTORS } from "@/lib/connectors/types";
import { isMockAiEnabled } from "@/lib/mock-ai";

/**
 * GET /api/org/tools — connected tools + available connectors.
 * POST — ensure a tool stub exists (for permission toggles before OAuth).
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    const { org, membership } = await getActiveWorkspace(user);
    const orgId = org.id;

    const tools = await listOrgTools(orgId);
    return Response.json({
      tools,
      canManage: membership.orgRole === "owner" || membership.orgRole === "admin",
      available: SUPPORTED_TOOLS.map((name) => ({
        toolName: name,
        auth: CONNECTORS[name].auth,
        oauthConfigured:
          name === "github"
            ? githubOAuthConfigured()
            : name === "linear" || name === "notion"
              ? oauthConfigured(name)
              : false,
        demoAvailable: name !== "slack" && isMockAiEnabled(),
        scopes: CONNECTORS[name].scopes,
        reads: CONNECTORS[name].reads,
        writes: CONNECTORS[name].writes,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;

    const body = (await request.json().catch(() => null)) as {
      tool_name?: unknown;
    } | null;

    if (!body || typeof body.tool_name !== "string" || !isSupportedToolName(body.tool_name)) {
      return Response.json(
        { error: "tool_name must be one of github, linear, slack, notion" },
        { status: 400 }
      );
    }

    await ensureOrgTool(orgId, body.tool_name);
    const tools = await listOrgTools(orgId);
    return Response.json({ tools }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
