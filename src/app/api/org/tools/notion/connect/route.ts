import { jsonError, requireAppUser } from "@/lib/auth";
import { requireWorkspaceAdmin } from "@/lib/connectors/admin";
import { buildAuthorizeUrl } from "@/lib/connectors/oauth";
import { ensureOrgTool } from "@/lib/tool-mesh";

/** GET /api/org/tools/notion/connect — redirect to the provider's sign-in. */
export async function GET() {
  try {
    const user = await requireAppUser();
    const { org } = await requireWorkspaceAdmin(user);
    await ensureOrgTool(org.id, "notion");
    return Response.redirect(buildAuthorizeUrl("notion", org.id), 302);
  } catch (error) {
    return jsonError(error);
  }
}
