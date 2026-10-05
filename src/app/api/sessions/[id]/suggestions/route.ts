import { jsonError, requireActor } from "@/lib/auth";
import { appendSessionEvent } from "@/lib/sessions/events";
import { requireSessionPermission } from "@/lib/rbac";
import { assertSessionAcceptsActivity } from "@/lib/sessions/send-block";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * POST /api/sessions/:id/suggestions
 * Body: { content: string }
 * Reviewer proposes a next message (observers are read-only).
 * Uses requireActor so guest reviewers (magic-link) can suggest; Clerk
 * team members always win over a guest cookie when both are present.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    const { session } = await requireSessionPermission(
      actor.user,
      sessionId,
      "suggestion.write",
      actor.guestSessionId
    );
    assertSessionAcceptsActivity(session);

    const body = (await request.json().catch(() => null)) as {
      content?: unknown;
    } | null;

    if (!body || typeof body.content !== "string" || !body.content.trim()) {
      return Response.json(
        { error: "content must be a non-empty string" },
        { status: 400 }
      );
    }

    const event = await appendSessionEvent({
      sessionId,
      eventType: "suggestion",
      actorId: actor.user.id,
      actorType: "human",
      payload: { content: body.content.trim() },
    });

    return Response.json({ event }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
