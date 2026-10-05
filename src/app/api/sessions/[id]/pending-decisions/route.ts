import { jsonError, requireActor } from "@/lib/auth";
import { getPendingDecisions } from "@/lib/sessions/handoff";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/sessions/:id/pending-decisions
 * Unresolved checkpoint_raised events (no matching checkpoint_resolved).
 * Read/aggregation only — guests may view (same session scope as events).
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    await requireSessionAccess(actor.user, sessionId, actor.guestSessionId);

    const data = await getPendingDecisions(sessionId);
    return Response.json(data);
  } catch (error) {
    return jsonError(error);
  }
}
