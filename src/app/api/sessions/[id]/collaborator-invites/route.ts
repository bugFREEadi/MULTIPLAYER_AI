import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import {
  createCollaboratorInvite,
  isExternalCollaboratorRole,
  listCollaboratorInvitesForSession,
} from "@/lib/collaborator-invites";
import { requireSessionPermission } from "@/lib/rbac";
import { canManageShare } from "@/lib/sessions/session-access";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/sessions/:id/collaborator-invites — list external collaborator invites.
 * POST — create invite (Clerk account required to accept); may flip visibility to client_facing.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { access } = await requireSessionAccess(user, sessionId);
    if (!canManageShare(access)) {
      throw new AuthError("Forbidden", 403);
    }
    const invites = await listCollaboratorInvitesForSession(sessionId);
    return Response.json({
      invites: invites.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        externalOrgName: i.externalOrgName,
        expiresAt: i.expiresAt?.toISOString() ?? null,
        createdAt: i.createdAt?.toISOString() ?? null,
        accepted: Boolean(i.acceptedUserId),
        invitePath: `/invite/collaborator/${i.token}`,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const { session } = await requireSessionPermission(
      user,
      sessionId,
      "members.manage"
    );
    if (!session.orgId) {
      throw new AuthError("Session has no workspace", 400);
    }

    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      role?: unknown;
      external_org_name?: unknown;
      expires_in_hours?: unknown;
    } | null;

    if (!body || typeof body.email !== "string") {
      return Response.json({ error: "email is required" }, { status: 400 });
    }
    if (typeof body.role !== "string" || !isExternalCollaboratorRole(body.role)) {
      return Response.json(
        {
          error:
            'role must be "pilot", "co_pilot", "reviewer", or "observer"',
        },
        { status: 400 }
      );
    }

    const result = await createCollaboratorInvite({
      sessionId,
      orgId: session.orgId,
      createdBy: user.id,
      email: body.email,
      role: body.role,
      externalOrgName:
        typeof body.external_org_name === "string"
          ? body.external_org_name
          : null,
      expiresInHours:
        typeof body.expires_in_hours === "number"
          ? body.expires_in_hours
          : undefined,
    });

    const origin = new URL(request.url).origin;

    return Response.json(
      {
        invite: {
          id: result.invite.id,
          email: result.invite.email,
          role: result.invite.role,
          externalOrgName: result.invite.externalOrgName,
          expiresAt: result.invite.expiresAt.toISOString(),
          invitePath: result.inviteUrlPath,
          inviteUrl: `${origin}${result.inviteUrlPath}`,
          token: result.token,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
