import { jsonError, requireAppUser } from "@/lib/auth";
import { getSessionControlState } from "@/lib/sessions/session-control";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const dynamic = "force-dynamic";

/** GET /api/sessions/:id/control — current mode, controller, pending requests. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    await requireSessionAccess(user, sessionId);
    const control = await getSessionControlState(sessionId, user.id);
    return Response.json(control, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
