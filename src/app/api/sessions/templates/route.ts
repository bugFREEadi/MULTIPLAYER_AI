import { jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import { listOrgSessionTemplates } from "@/lib/org-session-templates";
import { listSessionTemplates } from "@/lib/sessions/session-templates";

/**
 * GET /api/sessions/templates — builtins + org custom session types.
 * `templates` remains builtins for back-compat with the New Session picker.
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const builtins = listSessionTemplates();
    const custom = await listOrgSessionTemplates(orgId);    return Response.json({
      templates: builtins,
      builtins,
      custom,
    });
  } catch (error) {
    return jsonError(error);
  }
}
