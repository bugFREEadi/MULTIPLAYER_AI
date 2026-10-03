import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orgMemberships, sessionMembers, users } from "@/db/schema";
import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { isSessionRole } from "@/lib/rbac";
import { listSessionMembers, requireSessionAccess } from "@/lib/sessions";
import { appendSessionEvent } from "@/lib/events";
import { findOrgMemberByEmail, userIsOrgMember } from "@/lib/workspace";
import { assertCanChangeMemberRole } from "@/lib/session-access";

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
    const { session, access } = await requireSessionAccess(user, sessionId);

    if (!session.orgId) {
      throw new AuthError("Session has no workspace", 400);
    }
    const sessionOrgId = session.orgId;

    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      clerk_id?: unknown;
      user_id?: unknown;
      role?: unknown;
    } | null;

    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const clerkId =
      typeof body?.clerk_id === "string" ? body.clerk_id.trim() : "";
    const userId =
      typeof body?.user_id === "string" ? body.user_id.trim() : "";

    if (!email && !clerkId && !userId) {
      return Response.json(
        {
          error:
            "Provide email (preferred), user_id, or clerk_id to identify the teammate",
        },
        { status: 400 }
      );
    }

    if (typeof body?.role !== "string" || !isSessionRole(body.role)) {
      return Response.json(
        {
          error:
            "role must be one of owner|pilot|co_pilot|reviewer|observer|auditor",
        },
        { status: 400 }
      );
    }

    let target:
      | { id: string; name: string | null; email: string | null }
      | undefined;

    if (email.length > 0) {
      const member = await findOrgMemberByEmail(sessionOrgId, email);
      if (member) {
        target = { id: member.id, name: member.name, email: member.email };
      }
    }

    if (!target && clerkId) {
      const [byClerk] = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
        })
        .from(users)
        .innerJoin(
          orgMemberships,
          and(
            eq(orgMemberships.userId, users.id),
            eq(orgMemberships.orgId, sessionOrgId)
          )
        )
        .where(eq(users.clerkId, clerkId))
        .limit(1);
      target = byClerk;
    }

    if (!target && userId) {
      const inOrg = await userIsOrgMember(sessionOrgId, userId);
      if (inOrg) {
        const [byId] = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
          })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        target = byId;
      }
    }

    if (!target) {
      if (email) {
        const [anywhere] = await db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${email}`)
          .limit(1);
        if (anywhere) {
          const inOrg = await userIsOrgMember(sessionOrgId, anywhere.id);
          if (!inOrg) {
            throw new AuthError(
              "That user exists but is not in this workspace — invite them to the Team organization first",
              404
            );
          }
        }
      }
      throw new AuthError(
        "User not found in this workspace — they must sign in at least once and belong to this Team organization",
        404
      );
    }

    const [existing] = await db
      .select()
      .from(sessionMembers)
      .where(
        and(
          eq(sessionMembers.sessionId, sessionId),
          eq(sessionMembers.userId, target.id)
        )
      )
      .limit(1);

    if (existing) {
      assertCanChangeMemberRole(access, body.role, existing.role);
      await db
        .update(sessionMembers)
        .set({ role: body.role })
        .where(
          and(
            eq(sessionMembers.sessionId, sessionId),
            eq(sessionMembers.userId, target.id)
          )
        );
      const { onMemberRoleChanged } = await import("@/lib/session-control");
      await onMemberRoleChanged({
        sessionId,
        targetUserId: target.id,
        newRole: body.role,
      });
      if (existing.role !== body.role) {
        await appendSessionEvent({
          sessionId,
          eventType: "role_change",
          actorId: user.id,
          actorType: "human",
          payload: {
            target_user_id: target.id,
            target_email: target.email,
            from_role: existing.role,
            to_role: body.role,
          },
        });
      }
    } else {
      assertCanChangeMemberRole(access, body.role, null);
      await db.insert(sessionMembers).values({
        sessionId,
        userId: target.id,
        role: body.role,
      });
    }

    const members = await listSessionMembers(sessionId);
    const member = members.find((m) => m.userId === target.id) ?? null;
    return Response.json(
      { member, members },
      { status: existing ? 200 : 201 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
