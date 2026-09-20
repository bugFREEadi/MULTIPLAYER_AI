import { jsonError, requireAppUser } from "@/lib/auth";
import { dismissFirstSessionHint } from "@/lib/first-session-hint";

/**
 * PATCH /api/me/hints — dismiss first-session tip (Clerk users only).
 * Body: { action: "dismiss_first_session" }
 */
export async function PATCH(request: Request) {
  try {
    const user = await requireAppUser();
    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
    } | null;

    if (body?.action !== "dismiss_first_session") {
      return Response.json(
        { error: "action must be dismiss_first_session" },
        { status: 400 }
      );
    }

    const updated = await dismissFirstSessionHint(user.id);
    return Response.json({
      firstSessionHintDismissedAt:
        updated?.firstSessionHintDismissedAt?.toISOString() ??
        new Date().toISOString(),
    });
  } catch (error) {
    return jsonError(error);
  }
}
