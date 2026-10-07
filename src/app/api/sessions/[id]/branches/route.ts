import { jsonError, requireActor } from "@/lib/auth";
import { listChildBranches, listMergesForSession } from "@/lib/sessions/branching";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/sessions/:id/branches — child branches + merges involving this session.
 * Read-only; guests on the bound session may view.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    await requireSessionAccess(actor.user, sessionId, actor.guestSessionId);

    const [branches, merges] = await Promise.all([
      listChildBranches(sessionId),
      listMergesForSession(sessionId),
    ]);
    return Response.json({ branches, merges });
  } catch (error) {
    return jsonError(error);
  }
}
