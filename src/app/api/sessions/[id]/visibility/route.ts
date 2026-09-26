import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { setSessionVisibility } from "@/lib/guest-auth";
import { requireSessionPermission } from "@/lib/rbac";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/sessions/:id/visibility — internal_only | client_facing
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { session } = await requireSessionPermission(
      user,
      sessionId,
      "members.manage"
    );
    if (!session.orgId) {
      throw new AuthError("Session has no workspace", 400);
    }

    const body = (await request.json().catch(() => null)) as {
      visibility?: unknown;
    } | null;

    if (
      !body ||
      (body.visibility !== "internal_only" &&
        body.visibility !== "client_facing")
    ) {
      return Response.json(
        { error: 'visibility must be "internal_only" or "client_facing"' },
        { status: 400 }
      );
    }

    const updated = await setSessionVisibility({
      sessionId,
      orgId: session.orgId,
      visibility: body.visibility,
    });

    return Response.json({ session: updated });
  } catch (error) {
    return jsonError(error);
  }
}
