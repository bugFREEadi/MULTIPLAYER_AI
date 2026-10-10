import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orgs, sessions } from "@/db/schema";
import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import {
  assertCanChangeGeneralAccess,
  publishAccessChange,
} from "@/lib/sessions/session-access";
import { signalSessionAccess } from "@/lib/realtime";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/sessions/:id/general-access — private | team, and default role. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { session, access } = await requireSessionAccess(user, sessionId);
    assertCanChangeGeneralAccess(access);

    const body = (await request.json().catch(() => null)) as {
      general_access?: unknown;
      team_access_role?: unknown;
    } | null;

    const generalAccess =
      typeof body?.general_access === "string"
        ? body.general_access
        : session.generalAccess;
    const teamAccessRole =
      typeof body?.team_access_role === "string"
        ? body.team_access_role
        : session.teamAccessRole;

    if (generalAccess !== "private" && generalAccess !== "team") {
      return Response.json(
        { error: "general_access must be private or team" },
        { status: 400 }
      );
    }
    if (teamAccessRole !== "observer" && teamAccessRole !== "reviewer") {
      return Response.json(
        { error: "team_access_role must be observer or reviewer" },
        { status: 400 }
      );
    }

    if (session.orgId) {
      const [org] = await db
        .select({ kind: orgs.kind })
        .from(orgs)
        .where(eq(orgs.id, session.orgId))
        .limit(1);
      if (org?.kind === "personal") {
        throw new AuthError("Personal sessions are always private", 409);
      }
    }

    const [updated] = await db
      .update(sessions)
      .set({ generalAccess, teamAccessRole })
      .where(eq(sessions.id, sessionId))
      .returning();

    await signalSessionAccess(sessionId);
    await publishAccessChange({
      sessionId,
      actorId: user.id,
      generalAccess,
      teamAccessRole,
    });

    return Response.json({
      session: {
        id: updated.id,
        generalAccess: updated.generalAccess,
        teamAccessRole: updated.teamAccessRole,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
