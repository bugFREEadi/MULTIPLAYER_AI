import { jsonError, requireAppUser } from "@/lib/auth";
import { listOrgSessionTemplates } from "@/lib/org-session-templates";
import { listSessionTemplates } from "@/lib/session-templates";

/**
 * GET /api/sessions/templates — builtins + org custom session types.
 * `templates` remains builtins for back-compat with the New Session picker.
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    const builtins = listSessionTemplates();
    const custom = user.orgId
      ? await listOrgSessionTemplates(user.orgId)
      : [];
    return Response.json({
      templates: builtins,
      builtins,
      custom,
    });
  } catch (error) {
    return jsonError(error);
  }
}
