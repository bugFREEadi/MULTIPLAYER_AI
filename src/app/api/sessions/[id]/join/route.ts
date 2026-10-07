import { db } from "@/db";
import { sessionMembers } from "@/db/schema";
import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { appendSessionEvent } from "@/lib/sessions/events";
import { isSessionRole } from "@/lib/rbac";
import { assertJoinRole, isTeamAdminRole } from "@/lib/sessions/session-access";
import { listSessionMembers, requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/sessions/:id/join — Team Owner/Admin joins with a non-Owner role. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { access } = await requireSessionAccess(user, sessionId);
    if (access.source !== "team_admin" || !isTeamAdminRole(access.teamRole)) {
      throw new AuthError("Only a Team Owner or Admin can join this way", 403);
    }

    const body = (await request.json().catch(() => null)) as {
      role?: unknown;
    } | null;
    if (typeof body?.role !== "string" || !isSessionRole(body.role)) {
      return Response.json({ error: "role is required" }, { status: 400 });
    }
    assertJoinRole(body.role);

    await db.insert(sessionMembers).values({
      sessionId,
      userId: user.id,
      role: body.role,
    });

    await appendSessionEvent({
      sessionId,
      eventType: "member_added",
      actorId: user.id,
      actorType: "human",
      payload: {
        target_user_id: user.id,
        role: body.role,
        via: "team_admin_join",
      },
    });

    const members = await listSessionMembers(sessionId);
    return Response.json({
      role: body.role,
      source: "member",
      members,
    });
  } catch (error) {
    return jsonError(error);
  }
}
