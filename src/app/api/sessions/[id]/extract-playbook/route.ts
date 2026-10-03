import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { extractPlaybookFromSession } from "@/lib/playbooks";
import { requireSessionPermission } from "@/lib/rbac";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/sessions/:id/extract-playbook — "Make this repeatable"
 * Creates a workflow_patterns row with created_from_session_id set.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireAppUser();
    const { id } = await params;
    const { session } = await requireSessionPermission(
      user,
      id,
      "members.manage",
      null
    );
    if (!session.orgId) {
      throw new AuthError("Session has no workspace", 400);
    }

    let name: string | null = null;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as {
        name?: unknown;
      } | null;
      if (body?.name != null) {
        if (typeof body.name !== "string") {
          return Response.json(
            { error: "name must be a string" },
            { status: 400 }
          );
        }
        name = body.name.trim() || null;
      }
    }

    const { pattern, extraction, alreadyExisted } =
      await extractPlaybookFromSession({
        orgId: session.orgId,
        sessionId: id,
        actorId: user.id,
        name,
      });
    return Response.json(
      { pattern, extraction, alreadyExisted },
      { status: alreadyExisted ? 200 : 201 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
