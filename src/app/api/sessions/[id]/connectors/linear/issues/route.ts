import { jsonError, requireAppUser } from "@/lib/auth";
import { requestLinearIssue } from "@/lib/connectors/actions";
import { requireSessionPermission } from "@/lib/rbac";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/sessions/:id/connectors/linear/issues
 * Body: { title, description? } — asks for a Linear issue. Always answers with
 * the checkpoint that must be approved before anything is created.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { session } = await requireSessionPermission(user, sessionId, "checkpoint.raise_manual");
    if (!session.orgId) {
      return Response.json({ error: "Session has no organization" }, { status: 400 });
    }
    if (session.status === "completed") {
      return Response.json({ error: "This session is completed." }, { status: 409 });
    }

    const body = (await request.json().catch(() => null)) as {
      title?: unknown;
      description?: unknown;
    } | null;
    if (!body || typeof body.title !== "string") {
      return Response.json({ error: "Give the issue a title" }, { status: 400 });
    }

    const { checkpoint } = await requestLinearIssue({
      orgId: session.orgId,
      sessionId,
      actorId: user.id,
      title: body.title,
      description: typeof body.description === "string" ? body.description : "",
    });
    return Response.json({ checkpoint, paused: true }, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
