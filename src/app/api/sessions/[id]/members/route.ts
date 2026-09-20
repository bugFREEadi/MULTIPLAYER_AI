import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessionMembers, users } from "@/db/schema";
import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { isSessionRole, requireSessionPermission } from "@/lib/rbac";
import { listSessionMembers, requireSessionAccess } from "@/lib/sessions";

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
 * Prefer `email` (org teammate lookup). `clerk_id` still accepted for scripts.
 * Adds (or updates) a member — needed so non-pilots can join and post suggestions.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { id: sessionId } = await context.params;
    await requireSessionPermission(user, sessionId, "members.manage");

    if (!user.orgId) {
      throw new AuthError("User has no organization", 400);
    }

    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      clerk_id?: unknown;
      role?: unknown;
    } | null;

    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const clerkId =
      typeof body?.clerk_id === "string" ? body.clerk_id.trim() : "";

    if (!email && !clerkId) {
      return Response.json(
        { error: "Provide email (preferred) or clerk_id to identify the teammate" },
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

    let target =
      email.length > 0
        ? (
            await db
              .select()
              .from(users)
              .where(
                and(
                  eq(users.orgId, user.orgId),
                  sql`lower(${users.email}) = ${email}`
                )
              )
              .limit(1)
          )[0]
        : undefined;

    if (!target && clerkId) {
      const [byClerk] = await db
        .select()
        .from(users)
        .where(eq(users.clerkId, clerkId))
        .limit(1);
      target = byClerk;
    }

    if (!target) {
      // Distinguish "never signed in" vs "different org" when email was used.
      if (email) {
        const [anywhere] = await db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${email}`)
          .limit(1);
        if (anywhere && anywhere.orgId !== user.orgId) {
          throw new AuthError(
            "That user exists but is not in your organization — they must share this org before they can be added to the session",
            404
          );
        }
      }
      throw new AuthError(
        "User not found in your organization — they must sign in at least once (so their email is stored) and belong to this org",
        404
      );
    }

    if (target.orgId !== user.orgId) {
      throw new AuthError(
        "That user is not in your organization — they cannot be added to this session",
        403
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
      await db
        .update(sessionMembers)
        .set({ role: body.role })
        .where(
          and(
            eq(sessionMembers.sessionId, sessionId),
            eq(sessionMembers.userId, target.id)
          )
        );
    } else {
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
