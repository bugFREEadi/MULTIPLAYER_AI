import { jsonError, requireActor } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { isGuestClerkId } from "@/lib/guest-auth";
import { getActivityInbox } from "@/lib/activity/inbox";

/**
 * GET /api/activity            — sections plus counts
 * GET /api/activity?summary=1  — counts only (sidebar badge)
 * Read-only. Guests are refused. Content comes only from sessions the
 * caller can already list with a seat or team visibility.
 */
export async function GET(request: Request) {
  try {
    const actor = await requireActor();
    if (actor.guestSessionId || isGuestClerkId(actor.user.clerkId)) {
      throw new AuthError("Forbidden", 403);
    }
    const inbox = await getActivityInbox(actor);
    const summary = new URL(request.url).searchParams.get("summary");
    if (summary) {
      return Response.json({ counts: inbox.counts });
    }
    return Response.json(inbox);
  } catch (error) {
    return jsonError(error);
  }
}
