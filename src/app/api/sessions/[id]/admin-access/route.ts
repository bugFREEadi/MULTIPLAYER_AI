import { jsonError, requireActor } from "@/lib/auth";
import { readSessionAdminAccess } from "@/lib/sessions/admin-access-log";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** GET /api/sessions/:id/admin-access — team-admin view and export log. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    const rows = await readSessionAdminAccess({
      user: actor.user,
      sessionId,
      guestSessionId: actor.guestSessionId,
    });
    return Response.json({ rows });
  } catch (error) {
    return jsonError(error);
  }
}
