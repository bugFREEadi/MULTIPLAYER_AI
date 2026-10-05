import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import { curateMemoryFact, serializeFact } from "@/lib/memory/memory";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/org/memory/:id — approve (curated) or reject a pending fact.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
    } | null;

    if (
      !body ||
      (body.status !== "curated" && body.status !== "rejected")
    ) {
      return Response.json(
        { error: 'status must be "curated" or "rejected"' },
        { status: 400 }
      );
    }

    const fact = await curateMemoryFact({
      orgId: orgId,
      factId: id,
      status: body.status,
    });

    return Response.json({ fact: await serializeFact(fact) });
  } catch (error) {
    return jsonError(error);
  }
}
