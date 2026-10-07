import { jsonError, requireAppUser } from "@/lib/auth";
import {
  createOrgInviteForSettings,
  listOrgInvitesForSettings,
} from "@/lib/org/org-admin";
import { getActiveWorkspace } from "@/lib/org/workspace";

/**
 * Legacy GET/POST /api/org/invites — delegates to the same Owner/Admin
 * checks as /api/orgs/:orgId/invites, scoped to the active workspace.
 * Kept for onboarding + older e2e callers.
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const invites = await listOrgInvitesForSettings({
      actor: user,
      orgId: org.id,
    });
    return Response.json({
      invites: invites.map((i) => ({
        id: i.id,
        email: i.email,
        expiresAt: i.expiresAt?.toISOString() ?? null,
        createdAt: i.createdAt?.toISOString() ?? null,
        accepted: Boolean(i.acceptedUserId),
        invitePath: `/invite/org/${i.token}`,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);

    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      expires_in_hours?: unknown;
    } | null;

    if (!body || typeof body.email !== "string") {
      return Response.json({ error: "email is required" }, { status: 400 });
    }

    const result = await createOrgInviteForSettings({
      actor: user,
      orgId: org.id,
      email: body.email,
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
