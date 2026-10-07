import { jsonError, requireAppUser } from "@/lib/auth";
import { setActiveWorkspace } from "@/lib/org/workspace";

/**
 * POST /api/me/active-workspace — switch the viewing workspace.
 * Body: { orgId: string }
 */
export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    const body = (await request.json().catch(() => null)) as {
      orgId?: unknown;
    } | null;
    if (!body || typeof body.orgId !== "string" || !body.orgId.trim()) {
      return Response.json({ error: "orgId is required" }, { status: 400 });
    }
    const { org, membership } = await setActiveWorkspace(
      user.id,
      body.orgId.trim()
    );
    return Response.json({
      org: {
        id: org.id,
        name: org.name,
        kind: org.kind,
      },
      membership: {
        orgRole: membership.orgRole,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
