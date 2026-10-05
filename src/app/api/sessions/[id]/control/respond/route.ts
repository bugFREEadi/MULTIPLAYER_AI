import { jsonError, requireAppUser } from "@/lib/auth";
import { requireSessionAccess } from "@/lib/sessions/sessions";
import {
  respondControlRequest,
  getSessionControlState,
} from "@/lib/sessions/session-control";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** POST /api/sessions/:id/control/respond — { requestId, decision } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { membership } = await requireSessionAccess(user, sessionId);

    const body = (await request.json().catch(() => null)) as {
      requestId?: unknown;
      decision?: unknown;
    } | null;

    if (!body || typeof body.requestId !== "string" || !body.requestId) {
      return Response.json({ error: "requestId is required" }, { status: 400 });
    }
    if (body.decision !== "approve" && body.decision !== "deny") {
      return Response.json(
        { error: "decision must be approve|deny" },
        { status: 400 }
      );
    }

    const event = await respondControlRequest({
      sessionId,
      actor: user,
      actorRole: membership.role,
      requestId: body.requestId,
      decision: body.decision,
    });

    const control = await getSessionControlState(sessionId, user.id);
    return Response.json({ event, control });
  } catch (error) {
    return jsonError(error);
  }
}
