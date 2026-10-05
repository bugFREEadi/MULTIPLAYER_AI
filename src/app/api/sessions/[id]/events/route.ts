import { postUserMessage } from "@/lib/agent-loop";
import { jsonError, requireActor } from "@/lib/auth";
import { listSessionEvents } from "@/lib/sessions/events";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** GET /api/sessions/:id/events?since=N — events with sequence_number > N (default 0). */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    await requireSessionAccess(actor.user, sessionId, actor.guestSessionId);

    const { searchParams } = new URL(request.url);
    const sinceParam = searchParams.get("since");
    let since = 0;
    if (sinceParam != null && sinceParam !== "") {
      since = Number(sinceParam);
      if (!Number.isInteger(since) || since < 0) {
        return Response.json(
          { error: "since must be a non-negative integer" },
          { status: 400 }
        );
      }
    }

    const events = await listSessionEvents(sessionId, since);
    return Response.json({ events });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * POST /api/sessions/:id/events — append a user_message, then run the
 * single-agent loop which appends an agent_message via the same sequencer.
 * Keyword policies may raise a checkpoint and skip the agent turn.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    const body = (await request.json().catch(() => null)) as {
      event_type?: unknown;
      payload?: unknown;
    } | null;
    const result = await postUserMessage({
      user: actor.user,
      guestSessionId: actor.guestSessionId,
      sessionId,
      eventType: body?.event_type,
      payload: body?.payload,
    });
    return Response.json(result, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
