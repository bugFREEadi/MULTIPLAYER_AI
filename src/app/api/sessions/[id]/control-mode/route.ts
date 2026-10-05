import { jsonError, requireAppUser } from "@/lib/auth";
import { CONTROL_MODES, setControlMode } from "@/lib/sessions/session-control";
import { listSessionMembers, requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** PATCH /api/sessions/:id/control-mode — Owner only. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { membership } = await requireSessionAccess(user, sessionId);

    const body = (await request.json().catch(() => null)) as {
      mode?: unknown;
    } | null;

    if (
      !body ||
      typeof body.mode !== "string" ||
      !(CONTROL_MODES as readonly string[]).includes(body.mode)
    ) {
      return Response.json(
        { error: "mode must be one of open|request|locked" },
        { status: 400 }
      );
    }

    const result = await setControlMode({
      sessionId,
      actor: user,
      mode: body.mode as "open" | "request" | "locked",
    });

    const members = await listSessionMembers(sessionId);
    return Response.json({
      mode: result.mode,
      event: result.event,
      members,
      membershipRole: membership.role,
    });
  } catch (error) {
    return jsonError(error);
  }
}
