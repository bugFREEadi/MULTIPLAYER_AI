import { jsonError, requireAppUser } from "@/lib/auth";
import { requireWorkspaceAdmin } from "@/lib/connectors/admin";
import { buildAuthorizeUrl } from "@/lib/connectors/oauth";
import { ensureOrgTool } from "@/lib/tool-mesh";

/** GET /api/org/tools/linear/connect — redirect to the provider's sign-in. */
export async function GET() {
  try {
    const user = await requireAppUser();
    const { org } = await requireWorkspaceAdmin(user);
    await ensureOrgTool(org.id, "linear");
    return Response.redirect(buildAuthorizeUrl("linear", org.id), 302);
  } catch (error) {
    return jsonError(error);
  }
}
