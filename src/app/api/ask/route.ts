import { jsonError, requireActor } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { isGuestClerkId } from "@/lib/guest-auth";
import { askAcrossSessions, parseAskQuestion } from "@/lib/ask/ask";

/**
 * POST /api/ask  { question }
 * Read-only retrieval with citations over sessions the caller can open.
 * Guests are refused. Mock mode returns results only.
 */
export async function POST(request: Request) {
  try {
    const actor = await requireActor();
    if (actor.guestSessionId || isGuestClerkId(actor.user.clerkId)) {
      throw new AuthError("Forbidden", 403);
    }
    const body = (await request.json().catch(() => null)) as {
      question?: unknown;
    } | null;
    const parsed = parseAskQuestion(
      typeof body?.question === "string" ? body.question : ""
    );
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }
    return Response.json(await askAcrossSessions(actor, parsed));
  } catch (error) {
    return jsonError(error);
  }
}
