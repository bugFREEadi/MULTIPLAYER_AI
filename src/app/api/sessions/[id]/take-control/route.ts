import { jsonError, requireAppUser } from "@/lib/auth";
import {
  parseExpectedControllerUserId,
  postTakeControlAction,
} from "@/lib/sessions/session-control-api";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * POST /api/sessions/:id/take-control
 * Alias of control/take — same handler so behavior stays identical.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      expectedControllerUserId?: unknown;
    } | null;

    const result = await postTakeControlAction({
      user,
      sessionId,
      expectedControllerUserId: parseExpectedControllerUserId(body),
    });

    return Response.json(result);
  } catch (error) {
    return jsonError(error);
  }
}
