import { desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { sessionMembers, sessions } from "@/db/schema";
import { getOrgAgent } from "@/lib/agents";
import {
  AuthError,
  jsonError,
  requireActor,
  requireAppUser,
} from "@/lib/auth";
import { assertOrgBudgetAllowsNewWork } from "@/lib/budget";
import { seedRelatedContextEvent } from "@/lib/context-spine";
import { isGuestClerkId } from "@/lib/guest-auth";
import {
  getOrgSessionTemplate,
  seedCustomTemplateStateEvent,
} from "@/lib/org-session-templates";
import {
  isSessionTemplateId,
  SESSION_TEMPLATES,
  templateUsesRelatedContext,
} from "@/lib/session-templates";
import { seedTemplateStateEvent } from "@/lib/session-template-seed";

/**
 * GET /api/sessions
 * - Guests: only their magic-link session
 * - Org teammates: all sessions in their org UNION sessions they are members of
 *   (external collaborators only appear via membership — their org_id stays theirs)
 */
export async function GET() {
  try {
    const actor = await requireActor();

    if (actor.guestSessionId || isGuestClerkId(actor.user.clerkId)) {
      if (!actor.guestSessionId) {
        return Response.json({ sessions: [] });
      }
      const [session] = await db
        .select()
        .from(sessions)
        .where(eq(sessions.id, actor.guestSessionId))
        .limit(1);
      if (!session || session.visibility === "internal_only") {
        return Response.json({ sessions: [] });
      }
      return Response.json({ sessions: [session] });
    }

    const memberRows = await db
      .select({ sessionId: sessionMembers.sessionId })
      .from(sessionMembers)
      .where(eq(sessionMembers.userId, actor.user.id));
    const memberIds = memberRows.map((r) => r.sessionId);

    const orgId = actor.user.orgId;
    if (!orgId && memberIds.length === 0) {
      return Response.json({ sessions: [] });
    }

    const conditions = [];
    if (orgId) {
      conditions.push(eq(sessions.orgId, orgId));
    }
    if (memberIds.length > 0) {
      conditions.push(inArray(sessions.id, memberIds));
    }

    if (conditions.length === 0) {
      return Response.json({ sessions: [] });
    }

    const rows = await db
      .select()
      .from(sessions)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .orderBy(desc(sessions.createdAt));

    // External collaborators must not see other org sessions they aren't on —
    // org filter only includes THEIR org (usually empty freelancer org).
    // Membership adds invited host sessions. Filter out internal_only for
    // sessions where the user is only an external/guest member.
    const membershipMeta = await db
      .select({
        sessionId: sessionMembers.sessionId,
        isExternal: sessionMembers.isExternal,
        isGuest: sessionMembers.isGuest,
      })
      .from(sessionMembers)
      .where(eq(sessionMembers.userId, actor.user.id));
    const metaBySession = new Map(
      membershipMeta.map((m) => [m.sessionId, m] as const)
    );

    const visible = rows.filter((s) => {
      if (orgId && s.orgId === orgId) return true;
      const meta = metaBySession.get(s.id);
      if (!meta) return false;
      if (s.visibility === "internal_only" && (meta.isExternal || meta.isGuest)) {
        return false;
      }
      return true;
    });

    return Response.json({ sessions: visible });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    if (!user.orgId) {
      throw new AuthError("User has no organization", 400);
    }

    await assertOrgBudgetAllowsNewWork(user.orgId);

    let title: string | null = null;
    let sessionTemplate: string | null = null;
    let orgSessionTemplateId: string | null = null;
    let agentId: string | null = null;
    let subject: string | null = null;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as {
        title?: unknown;
        session_template?: unknown;
        org_session_template_id?: unknown;
        agent_id?: unknown;
        subject?: unknown;
      } | null;
      if (body?.title != null) {
        if (typeof body.title !== "string") {
          return Response.json({ error: "title must be a string" }, { status: 400 });
        }
        title = body.title.trim() || null;
      }
      if (body?.subject != null) {
        if (typeof body.subject !== "string") {
          return Response.json(
            { error: "subject must be a string" },
            { status: 400 }
          );
        }
        subject = body.subject.trim() || null;
      }
      if (
        body?.org_session_template_id != null &&
        body.org_session_template_id !== ""
      ) {
        if (typeof body.org_session_template_id !== "string") {
          return Response.json(
            { error: "org_session_template_id must be a string" },
            { status: 400 }
          );
        }
        const custom = await getOrgSessionTemplate(
          user.orgId,
          body.org_session_template_id
        );
        if (!custom) {
          return Response.json(
            { error: "org_session_template_id not found in your org" },
            { status: 400 }
          );
        }
        orgSessionTemplateId = custom.id;
        if (!title) {
          title = subject || custom.name;
        }
      } else if (body?.session_template != null && body.session_template !== "") {
        if (!isSessionTemplateId(body.session_template)) {
          return Response.json(
            {
              error:
                "session_template must be a known built-in id or null (use org_session_template_id for custom types)",
            },
            { status: 400 }
          );
        }
        sessionTemplate = body.session_template;
        if (!title) {
          title =
            subject || SESSION_TEMPLATES[body.session_template].defaultTitle;
        }
      }
      if (body?.agent_id != null && body.agent_id !== "") {
        if (typeof body.agent_id !== "string") {
          return Response.json(
            { error: "agent_id must be a string" },
            { status: 400 }
          );
        }
        const agent = await getOrgAgent(user.orgId, body.agent_id);
        if (!agent || agent.status !== "active") {
          return Response.json(
            { error: "agent_id must reference an active org agent" },
            { status: 400 }
          );
        }
        agentId = agent.id;
      }
    }

    const contextSubject =
      subject ||
      title ||
      (sessionTemplate
        ? SESSION_TEMPLATES[sessionTemplate as keyof typeof SESSION_TEMPLATES]
            ?.defaultTitle
        : null);

    const created = await db.transaction(async (tx) => {
      const [session] = await tx
        .insert(sessions)
        .values({
          orgId: user.orgId,
          title: title || contextSubject,
          sessionTemplate,
          orgSessionTemplateId,
          agentId,
          createdBy: user.id,
          status: "active",
          visibility: "internal_only",
        })
        .returning();

      await tx.insert(sessionMembers).values({
        sessionId: session.id,
        userId: user.id,
        role: "owner",
      });

      return session;
    });

    if (sessionTemplate && isSessionTemplateId(sessionTemplate)) {
      await seedTemplateStateEvent({
        sessionId: created.id,
        actorId: user.id,
        templateId: sessionTemplate,
      });
      if (templateUsesRelatedContext(sessionTemplate)) {
        await seedRelatedContextEvent({
          sessionId: created.id,
          actorId: user.id,
          orgId: user.orgId,
          templateId: sessionTemplate,
          subject:
            contextSubject || SESSION_TEMPLATES[sessionTemplate].defaultTitle,
        });
      }
    } else if (orgSessionTemplateId) {
      const custom = await getOrgSessionTemplate(
        user.orgId,
        orgSessionTemplateId
      );
      if (custom) {
        await seedCustomTemplateStateEvent({
          sessionId: created.id,
          actorId: user.id,
          template: custom,
        });
      }
    }

    return Response.json({ session: created }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
