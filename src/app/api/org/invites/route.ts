import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { createOrgInvite, listOrgInvites } from "@/lib/org-invites";

/**
 * GET /api/org/invites — list org invites for the signed-in user's org.
 * POST — create org invite + inviteUrl.
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    if (!user.orgId) {
      throw new AuthError("User has no organization", 400);
    }
    const invites = await listOrgInvites(user.orgId);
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
    if (!user.orgId) {
      throw new AuthError("User has no organization", 400);
    }

    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      expires_in_hours?: unknown;
    } | null;

    if (!body || typeof body.email !== "string") {
      return Response.json({ error: "email is required" }, { status: 400 });
    }

    const result = await createOrgInvite({
      orgId: user.orgId,
      createdBy: user.id,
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
