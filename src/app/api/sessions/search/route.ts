import { jsonError, requireActor } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { isGuestClerkId } from "@/lib/guest-auth";
import {
  parseEventSearch,
  searchVisibleEvents,
} from "@/lib/sessions/event-search";

/**
 * GET /api/sessions/search?q=
 * Read-only. Guests are refused. Signed-in callers search messages in
 * sessions they can already list.
 */
export async function GET(request: Request) {
  try {
    const actor = await requireActor();
    if (actor.guestSessionId || isGuestClerkId(actor.user.clerkId)) {
      throw new AuthError("Forbidden", 403);
    }
    const q = new URL(request.url).searchParams.get("q") ?? "";
    const parsed = parseEventSearch(q);
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }
    const { results, hasMore } = await searchVisibleEvents(actor, parsed);
    return Response.json({ results, hasMore });
  } catch (error) {
    return jsonError(error);
  }
}
