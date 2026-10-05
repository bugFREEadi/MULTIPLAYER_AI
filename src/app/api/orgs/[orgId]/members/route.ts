import { jsonError, requireAppUser } from "@/lib/auth";
import { listOrgMembers } from "@/lib/org/org-admin";

type Ctx = { params: Promise<{ orgId: string }> };

/** GET /api/orgs/:orgId/members?q= */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const q = new URL(request.url).searchParams.get("q") ?? undefined;
    const members = await listOrgMembers({
      actor: user,
      orgId,
      search: q || undefined,
    });
    return Response.json({ members });
  } catch (error) {
    return jsonError(error);
  }
}
