import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import {
  assertRequestRole,
  canManageShare,
  createAccessRequest,
  getSessionAccess,
  listPendingAccessRequests,
  resolveAccessRequest,
} from "@/lib/sessions/session-access";
import { listSessionMembers } from "@/lib/sessions/sessions";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET pending requests (Owner and Team Owner/Admin).
 * POST creates a request. Team members without view use this from the
 * request-access page, so a missing view is allowed when requestAccess is set.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const access = await getSessionAccess(user, sessionId);
    if (!access.canView || !canManageShare(access)) {
      return Response.json({ requests: [] });
    }
    const requests = await listPendingAccessRequests(sessionId);
    return Response.json({ requests });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const access = await getSessionAccess(user, sessionId);
    if (!access.session || access.notFound) {
      throw new AuthError("Session not found", 404);
    }
    if (access.source === "member" || access.source === "guest") {
      throw new AuthError("You already have a session role", 409);
    }
    if (!access.requestAccess && access.source !== "team" && access.source !== "team_admin") {
      throw new AuthError("Session not found", 404);
    }
    if (access.source === "team_admin") {
      throw new AuthError("Join the session instead of requesting access", 409);
    }

    const body = (await request.json().catch(() => null)) as {
      requested_role?: unknown;
      role?: unknown;
    } | null;
    const requested =
      typeof body?.requested_role === "string"
        ? body.requested_role
        : typeof body?.role === "string"
          ? body.role
          : "";
    assertRequestRole(requested);

    const row = await createAccessRequest({
      sessionId,
      userId: user.id,
      requestedRole: requested,
    });
    return Response.json({ request: row }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      role?: unknown;
      request_id?: unknown;
    } | null;
    const result = await resolveAccessRequest({
      user,
      sessionId,
      action: typeof body?.action === "string" ? body.action : "",
      requestId: typeof body?.request_id === "string" ? body.request_id : "",
      role: typeof body?.role === "string" ? body.role : null,
    });
    const members = result.listMembers
      ? await listSessionMembers(sessionId)
      : undefined;
    return Response.json({ request: result.request, members });
  } catch (error) {
    return jsonError(error);
  }
}
