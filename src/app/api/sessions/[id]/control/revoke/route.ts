import { jsonError, requireAppUser } from "@/lib/auth";
import { requireSessionAccess } from "@/lib/sessions/sessions";
import {
  revokeControl,
  getSessionControlState,
} from "@/lib/sessions/session-control";
import { listSessionMembers } from "@/lib/sessions/sessions";
import { parseExpectedControllerUserId } from "@/lib/sessions/session-control-api";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** POST /api/sessions/:id/control/revoke — { expectedControllerUserId? } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { membership } = await requireSessionAccess(user, sessionId);

    const body = (await request.json().catch(() => null)) as {
      expectedControllerUserId?: unknown;
    } | null;

    const event = await revokeControl({
      sessionId,
      actor: user,
      actorRole: membership.role,
      expectedControllerUserId: parseExpectedControllerUserId(body),
    });

    const [members, control] = await Promise.all([
      listSessionMembers(sessionId),
      getSessionControlState(sessionId, user.id),
    ]);
    return Response.json({ event, members, control });
  } catch (error) {
    return jsonError(error);
  }
}
