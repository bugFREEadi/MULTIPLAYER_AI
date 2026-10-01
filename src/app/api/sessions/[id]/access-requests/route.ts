import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { sessionAccessRequests, sessionMembers } from "@/db/schema";
import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { appendSessionEvent } from "@/lib/events";
import {
  assertJoinRole,
  assertRequestRole,
  canManageShare,
  createAccessRequest,
  getSessionAccess,
  listPendingAccessRequests,
} from "@/lib/session-access";
import { listSessionMembers } from "@/lib/sessions";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET pending requests (Owner and Team Owner/Admin).
 * POST creates a request. Team members without view use this from the
 * request-access page, so a missing view is allowed when requestAccess is set.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const access = await getSessionAccess(user, sessionId);
    if (!access.canView || !canManageShare(access)) {
      return Response.json({ requests: [] });
    }
    const requests = await listPendingAccessRequests(sessionId);
    return Response.json({ requests });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const access = await getSessionAccess(user, sessionId);
    if (!access.session || access.notFound) {
      throw new AuthError("Session not found", 404);
    }
    if (access.source === "member" || access.source === "guest") {
      throw new AuthError("You already have a session role", 409);
    }
    if (!access.requestAccess && access.source !== "team" && access.source !== "team_admin") {
      throw new AuthError("Session not found", 404);
    }
    if (access.source === "team_admin") {
      throw new AuthError("Join the session instead of requesting access", 409);
    }

    const body = (await request.json().catch(() => null)) as {
      requested_role?: unknown;
      role?: unknown;
    } | null;
    const requested =
      typeof body?.requested_role === "string"
        ? body.requested_role
        : typeof body?.role === "string"
          ? body.role
          : "";
    assertRequestRole(requested);

    const row = await createAccessRequest({
      sessionId,
      userId: user.id,
      requestedRole: requested,
    });
    return Response.json({ request: row }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    const access = await getSessionAccess(user, sessionId);

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      role?: unknown;
      request_id?: unknown;
    } | null;
    const action = body?.action;
    const requestId =
      typeof body?.request_id === "string" ? body.request_id : "";
    if (!requestId) {
      return Response.json({ error: "request_id is required" }, { status: 400 });
    }
    if (action !== "approve" && action !== "deny" && action !== "cancel") {
      return Response.json(
        { error: "action must be approve, deny, or cancel" },
        { status: 400 }
      );
    }

    if (action !== "cancel" && (!access.canView || !canManageShare(access))) {
      throw new AuthError("Forbidden", 403);
    }
    if (!access.session || access.notFound) {
      throw new AuthError("Session not found", 404);
    }

    const [row] = await db
      .select()
      .from(sessionAccessRequests)
      .where(
        and(
          eq(sessionAccessRequests.id, requestId),
          eq(sessionAccessRequests.sessionId, sessionId)
        )
      )
      .limit(1);
    if (!row || row.status !== "pending") {
      throw new AuthError("Request not found", 404);
    }

    if (action === "cancel") {
      if (row.userId !== user.id) {
        throw new AuthError("Only the requester can cancel", 403);
      }
      const [updated] = await db
        .update(sessionAccessRequests)
        .set({ status: "cancelled", resolvedAt: new Date(), resolvedBy: user.id })
        .where(eq(sessionAccessRequests.id, row.id))
        .returning();
      await appendSessionEvent({
        sessionId,
        eventType: "access_request_resolved",
        actorId: user.id,
        actorType: "human",
        payload: {
          user_id: row.userId,
          status: "cancelled",
          request_id: row.id,
        },
      });
      return Response.json({ request: updated });
    }

    const role =
      action === "approve"
        ? typeof body?.role === "string"
          ? body.role
          : row.requestedRole
        : null;
    if (action === "approve") {
      assertJoinRole(role ?? "");
      await db
        .insert(sessionMembers)
        .values({
          sessionId,
          userId: row.userId,
          role: role!,
        })
        .onConflictDoUpdate({
          target: [sessionMembers.sessionId, sessionMembers.userId],
          set: { role: role! },
        });
      await appendSessionEvent({
        sessionId,
        eventType: "member_added",
        actorId: user.id,
        actorType: "human",
        payload: {
          target_user_id: row.userId,
          role,
          via: "access_request",
        },
      });
    }

    const status = action === "approve" ? "approved" : "denied";
    const [updated] = await db
      .update(sessionAccessRequests)
      .set({
        status,
        resolvedAt: new Date(),
        resolvedBy: user.id,
      })
      .where(eq(sessionAccessRequests.id, row.id))
      .returning();

    await appendSessionEvent({
      sessionId,
      eventType: "access_request_resolved",
      actorId: user.id,
      actorType: "human",
      payload: {
        user_id: row.userId,
        status,
        role,
        request_id: row.id,
      },
    });

    const members =
      action === "approve" ? await listSessionMembers(sessionId) : undefined;
    return Response.json({ request: updated, members });
  } catch (error) {
    return jsonError(error);
  }
}
