import { jsonError, requireAppUser } from "@/lib/auth";
import { requireSessionAccess } from "@/lib/sessions/sessions";
import {
  releaseControl,
  getSessionControlState,
} from "@/lib/sessions/session-control";
import { listSessionMembers } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** POST /api/sessions/:id/control/release */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    await requireSessionAccess(user, sessionId);

    const event = await releaseControl({ sessionId, actor: user });
    const [members, control] = await Promise.all([
      listSessionMembers(sessionId),
      getSessionControlState(sessionId, user.id),
    ]);
    return Response.json({ event, members, control });
  } catch (error) {
    return jsonError(error);
  }
}
