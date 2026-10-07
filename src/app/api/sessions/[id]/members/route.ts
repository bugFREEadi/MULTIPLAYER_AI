import { jsonError, requireAppUser } from "@/lib/auth";
import { addOrUpdateSessionMember, listSessionMembers, requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** GET /api/sessions/:id/members — participant list for role badges. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    await requireSessionAccess(user, sessionId);
    const members = await listSessionMembers(sessionId);
    return Response.json({ members });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * POST /api/sessions/:id/members
 * Body: { role: string, email?: string, clerk_id?: string }
 * Prefer `email` (session workspace teammate lookup). `clerk_id` still accepted for scripts.
 * Search is scoped to members of the **session's** org only.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      clerk_id?: unknown;
      user_id?: unknown;
      role?: unknown;
    } | null;

    const result = await addOrUpdateSessionMember({
      user,
      sessionId,
      email: typeof body?.email === "string" ? body.email.trim().toLowerCase() : "",
      clerkId: typeof body?.clerk_id === "string" ? body.clerk_id.trim() : "",
      userId: typeof body?.user_id === "string" ? body.user_id.trim() : "",
      role: typeof body?.role === "string" ? body.role : "",
    });
    return Response.json(
      { member: result.member, members: result.members },
      { status: result.created ? 201 : 200 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
