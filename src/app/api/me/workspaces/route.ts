import { jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace, listUserWorkspaces } from "@/lib/org/workspace";

export const dynamic = "force-dynamic";

/**
 * GET /api/me/workspaces — Personal first, then Team organizations.
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    const active = await getActiveWorkspace(user);
    const workspaces = await listUserWorkspaces(user.id, active.org.id);
    return Response.json(
      {
        userId: user.id,
        activeOrgId: active.org.id,
        workspaces,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return jsonError(error);
  }
}
