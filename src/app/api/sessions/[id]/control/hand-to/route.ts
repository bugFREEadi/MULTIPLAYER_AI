import { jsonError, requireAppUser } from "@/lib/auth";
import { requireSessionAccess } from "@/lib/sessions/sessions";
import {
  handControlTo,
  getSessionControlState,
} from "@/lib/sessions/session-control";
import { listSessionMembers } from "@/lib/sessions/sessions";
import { parseExpectedControllerUserId } from "@/lib/sessions/session-control-api";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** POST /api/sessions/:id/control/hand-to — { memberId, expectedControllerUserId? } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { membership } = await requireSessionAccess(user, sessionId);

    const body = (await request.json().catch(() => null)) as {
      memberId?: unknown;
      expectedControllerUserId?: unknown;
    } | null;

    if (!body || typeof body.memberId !== "string" || !body.memberId) {
      return Response.json(
        { error: "memberId (user id) is required" },
        { status: 400 }
      );
    }

    const event = await handControlTo({
      sessionId,
      actor: user,
      actorRole: membership.role,
      targetUserId: body.memberId,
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
