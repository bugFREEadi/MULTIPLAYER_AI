import { jsonError, requireAppUser } from "@/lib/auth";
import { transferOwnership } from "@/lib/org/org-admin";

type Ctx = { params: Promise<{ orgId: string }> };

/** POST /api/orgs/:orgId/transfer-ownership { userId, confirmName } */
export async function POST(request: Request, ctx: Ctx) {
  try {
    const user = await requireAppUser();
    const { orgId } = await ctx.params;
    const body = (await request.json().catch(() => null)) as {
      userId?: unknown;
      confirmName?: unknown;
    } | null;
    if (!body || typeof body.userId !== "string") {
      return Response.json({ error: "userId is required" }, { status: 400 });
    }
    if (typeof body.confirmName !== "string") {
      return Response.json(
        { error: "confirmName is required" },
        { status: 400 }
      );
    }
    const result = await transferOwnership({
      actor: user,
      orgId,
      newOwnerUserId: body.userId,
      confirmName: body.confirmName,
    });
    return Response.json({
      ok: true,
      org: {
        id: result.org.id,
        name: result.org.name,
        kind: result.org.kind,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
