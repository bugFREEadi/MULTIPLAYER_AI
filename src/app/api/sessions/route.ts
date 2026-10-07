import { jsonError, requireActor, requireAppUser } from "@/lib/auth";
import {
  createWorkspaceSession,
  listSessionsForActor,
} from "@/lib/sessions/sessions";

/**
 * GET /api/sessions
 * - Guests: only their magic-link session
 * - Active workspace sessions only (no mixing other Team/Personal workspaces)
 * - Plus collaborative memberships outside orgs the user belongs to
 *   (external/guest, or legacy session_members without org_membership)
 */
export async function GET() {
  try {
    const actor = await requireActor();
    return Response.json(await listSessionsForActor(actor));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    let body: Record<string, unknown> | null = null;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      body = (await request.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
    }
    const session = await createWorkspaceSession(user, body);
    return Response.json({ session }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
