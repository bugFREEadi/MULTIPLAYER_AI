import { jsonError, requireAppUser } from "@/lib/auth";
import {
  createOrgInviteForSettings,
  listOrgInvitesForSettings,
} from "@/lib/org/org-admin";

type Ctx = { params: Promise<{ orgId: string }> };

/** GET /api/orgs/:orgId/invites */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const invites = await listOrgInvitesForSettings({ actor: user, orgId });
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

/** POST /api/orgs/:orgId/invites { email, expires_in_hours? } */
export async function POST(request: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      expires_in_hours?: unknown;
    } | null;
    if (!body || typeof body.email !== "string") {
      return Response.json({ error: "email is required" }, { status: 400 });
    }
    const result = await createOrgInviteForSettings({
      actor: user,
      orgId,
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
