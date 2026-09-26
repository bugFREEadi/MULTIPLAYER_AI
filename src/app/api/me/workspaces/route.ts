import { jsonError, requireAppUser } from "@/lib/auth";
import {
  getActiveWorkspace,
  listUserWorkspaces,
  setActiveWorkspace,
} from "@/lib/workspace";

/**
 * GET /api/me/workspaces — Personal first, then Team organizations.
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    const active = await getActiveWorkspace(user);
    const workspaces = await listUserWorkspaces(user.id, active.org.id);
    return Response.json({
      activeOrgId: active.org.id,
      workspaces,
    });
  } catch (error) {
    return jsonError(error);
  }
}
