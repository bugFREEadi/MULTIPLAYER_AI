import { jsonError, requireAppUser } from "@/lib/auth";
import { createTeamOrganization } from "@/lib/org/workspace";

/**
 * POST /api/orgs — create a Team organization; caller = Owner; switches active workspace.
 * Body: { name: string }
 */
export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
    } | null;
    if (!body || typeof body.name !== "string") {
      return Response.json({ error: "name is required" }, { status: 400 });
    }
    const { org, membership } = await createTeamOrganization({
      user,
      name: body.name,
    });
    return Response.json(
      {
        org: {
          id: org.id,
          name: org.name,
          kind: org.kind,
        },
        membership: {
          orgRole: membership.orgRole,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
