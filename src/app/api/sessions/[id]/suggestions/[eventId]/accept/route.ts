import { jsonError, requireAppUser } from "@/lib/auth";
import { requireSessionPermission } from "@/lib/rbac";
import { rethrowSendBlock } from "@/lib/sessions/send-block";
import { acceptSuggestion } from "@/lib/sessions/suggestions";

type RouteContext = {
  params: Promise<{ id: string; eventId: string }>;
};

/**
 * POST /api/sessions/:id/suggestions/:eventId/accept
 * Controller or Owner accepts → user_message + streamed agent reply.
 * Owner accepting while not controlling auto-takes control first.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId, eventId } = await context.params;
    const { membership } = await requireSessionPermission(
      user,
      sessionId,
      "suggestion.resolve"
    );

    const { ensureOwnerControlForAccept, touchLastActive } = await import(
      "@/lib/sessions/session-control"
    );
    await ensureOwnerControlForAccept({
      sessionId,
      actor: user,
      actorRole: membership.role,
    });

    await request.text().catch(() => "");

    const response = await acceptSuggestion({
      sessionId,
      suggestionEventId: eventId,
      actorId: user.id,
    });

    await touchLastActive(sessionId, user.id);
    return response;
  } catch (error) {
    try {
      rethrowSendBlock(error);
    } catch (mapped) {
      return jsonError(mapped);
    }
  }
}
