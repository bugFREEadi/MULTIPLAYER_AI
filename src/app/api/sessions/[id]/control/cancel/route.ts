import { jsonError, requireAppUser } from "@/lib/auth";
import { requireSessionAccess } from "@/lib/sessions/sessions";
import {
  cancelControlRequest,
  getSessionControlState,
} from "@/lib/sessions/session-control";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** POST /api/sessions/:id/control/cancel — { requestId } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    await requireSessionAccess(user, sessionId);

    const body = (await request.json().catch(() => null)) as {
      requestId?: unknown;
    } | null;

    if (!body || typeof body.requestId !== "string" || !body.requestId) {
      return Response.json({ error: "requestId is required" }, { status: 400 });
    }

    await cancelControlRequest({
      sessionId,
      actor: user,
      requestId: body.requestId,
    });

    const control = await getSessionControlState(sessionId, user.id);
    return Response.json({ control });
  } catch (error) {
    return jsonError(error);
  }
}
