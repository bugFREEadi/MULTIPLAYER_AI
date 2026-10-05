import { jsonError, requireAppUser } from "@/lib/auth";
import { requireSessionPermission } from "@/lib/rbac";
import {
  requestControl,
  getSessionControlState,
} from "@/lib/sessions/session-control";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** POST /api/sessions/:id/control/request */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { membership } = await requireSessionPermission(
      user,
      sessionId,
      "session.take_control"
    );

    const { request, event } = await requestControl({
      sessionId,
      actor: user,
      actorRole: membership.role,
    });

    const control = await getSessionControlState(sessionId, user.id);
    return Response.json({ request, event, control }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
