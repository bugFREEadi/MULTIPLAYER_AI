import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { orgMemberships, sessionMembers, sessions } from "@/db/schema";
import { getOrgAgent } from "@/lib/agents";
import {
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
import { listAccessibleSessions } from "@/lib/session-access";
import {
  isSessionTemplateId,
  SESSION_TEMPLATES,
  templateUsesRelatedContext,
} from "@/lib/session-templates";
import { seedTemplateStateEvent } from "@/lib/session-template-seed";
import { getActiveWorkspace } from "@/lib/workspace";

type CreateSessionBody = {
  title?: unknown;
  session_template?: unknown;
  org_session_template_id?: unknown;
  agent_id?: unknown;
  subject?: unknown;
  general_access?: unknown;
  team_access_role?: unknown;
};

/**
 * GET /api/sessions
 * - Guests: only their magic-link session
 * - Active workspace sessions only (no mixing other Team/Personal workspaces)
 * - Plus collaborative memberships outside orgs the user belongs to
 *   (external/guest, or legacy session_members without org_membership)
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
      const [guestMember] = await db
        .select({ role: sessionMembers.role })
        .from(sessionMembers)
        .where(
          and(
            eq(sessionMembers.sessionId, session.id),
            eq(sessionMembers.userId, actor.user.id)
          )
        )
        .limit(1);
      return Response.json({
        sessions: [
          {
            ...session,
            generalAccess: session.generalAccess,
            access: {
              source: "guest",
              role: guestMember?.role ?? "observer",
              generalAccess: session.generalAccess,
              ownerName: null,
              lastActivity: null,
            },
          },
        ],
      });
    }

    const { org } = await getActiveWorkspace(actor.user);
    const orgId = org.id;

    const myOrgs = await db
      .select({ orgId: orgMemberships.orgId })
      .from(orgMemberships)
      .where(eq(orgMemberships.userId, actor.user.id));
    const myOrgIds = new Set(myOrgs.map((o) => o.orgId));

    const memberRows = await db
      .select({
        sessionId: sessionMembers.sessionId,
        role: sessionMembers.role,
        isExternal: sessionMembers.isExternal,
        isGuest: sessionMembers.isGuest,
      })
      .from(sessionMembers)
      .where(eq(sessionMembers.userId, actor.user.id));

    const collabIds: string[] = [];
    if (memberRows.length > 0) {
      const memberSessionIds = memberRows.map((r) => r.sessionId);
      const memberSessions = await db
        .select({ id: sessions.id, orgId: sessions.orgId })
        .from(sessions)
        .where(inArray(sessions.id, memberSessionIds));
      const orgBySession = new Map(
        memberSessions.map((s) => [s.id, s.orgId] as const)
      );
      for (const m of memberRows) {
        if (m.isExternal || m.isGuest) {
          collabIds.push(m.sessionId);
          continue;
        }
        const sOrg = orgBySession.get(m.sessionId);
        // Outside any workspace the user belongs to → always list (legacy / external)
        if (!sOrg || !myOrgIds.has(sOrg)) {
          collabIds.push(m.sessionId);
        }
        // In another of my workspaces → hidden until switch (not mixed)
      }
    }

    const accessible = await listAccessibleSessions(actor.user.id, orgId);
    const accessById = new Map(accessible.map((row) => [row.id, row]));

    const conditions = [
      accessible.length > 0
        ? inArray(
            sessions.id,
            accessible.map((row) => row.id)
          )
        : eq(sessions.id, "00000000-0000-0000-0000-000000000000"),
    ];
    if (collabIds.length > 0) {
      conditions.push(inArray(sessions.id, collabIds));
    }

    const rows = await db
      .select()
      .from(sessions)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .orderBy(desc(sessions.createdAt));

    const metaBySession = new Map(
      memberRows.map((m) => [m.sessionId, m] as const)
    );

    const visible = rows.filter((s) => {
      if (s.orgId === orgId) return true;
      const meta = metaBySession.get(s.id);
      if (!meta) return false;
      if (s.visibility === "internal_only" && (meta.isExternal || meta.isGuest)) {
        return false;
      }
      return true;
    });

    return Response.json({
      sessions: visible.map((session) => {
        const known = accessById.get(session.id);
        const member = metaBySession.get(session.id);
        const source =
          known?.source ??
          (member?.isGuest ? "guest" : member ? "member" : "team");
        const role = known?.role ?? member?.role ?? "observer";
        const generalAccess = known?.generalAccess || session.generalAccess;
        return {
          ...session,
          generalAccess,
          access: {
            source,
            role,
            generalAccess,
            explicitMember: known?.explicitMember ?? Boolean(member && !member.isGuest),
            ownerName: known?.ownerName ?? null,
            lastActivity: known?.lastActivity ?? null,
          },
        };
      }),
      workspace: {
        id: org.id,
        name: org.name,
        kind: org.kind,
        defaultSessionVisibility: org.defaultSessionVisibility,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;

    await assertOrgBudgetAllowsNewWork(orgId);

    let title: string | null = null;
    let sessionTemplate: string | null = null;
    let orgSessionTemplateId: string | null = null;
    let agentId: string | null = null;
    let subject: string | null = null;
    let body: CreateSessionBody | null = null;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      body = (await request.json().catch(() => null)) as CreateSessionBody | null;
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
          orgId,
          body.org_session_template_id
        );
        if (!custom) {
          return Response.json(
            { error: "org_session_template_id not found in your workspace" },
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
        const agent = await getOrgAgent(orgId, body.agent_id);
        if (!agent || agent.status !== "active") {
          return Response.json(
            { error: "agent_id must reference an active workspace agent" },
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

    let generalAccess = org.kind === "personal" ? "private" : org.defaultSessionVisibility;
    if (generalAccess !== "private" && generalAccess !== "team") {
      generalAccess = org.kind === "personal" ? "private" : "team";
    }
    const requestedAccess =
      typeof body?.general_access === "string" ? body.general_access : null;
    if (requestedAccess) {
      if (requestedAccess !== "private" && requestedAccess !== "team") {
        return Response.json(
          { error: "general_access must be private or team" },
          { status: 400 }
        );
      }
      if (org.kind === "personal" && requestedAccess === "team") {
        return Response.json(
          { error: "Personal sessions are always private" },
          { status: 409 }
        );
      }
      generalAccess = requestedAccess;
    }
    let teamAccessRole = "observer";
    if (typeof body?.team_access_role === "string") {
      if (body.team_access_role !== "observer" && body.team_access_role !== "reviewer") {
        return Response.json(
          { error: "team_access_role must be observer or reviewer" },
          { status: 400 }
        );
      }
      teamAccessRole = body.team_access_role;
    }

    const created = await db.transaction(async (tx) => {
      const [session] = await tx
        .insert(sessions)
        .values({
          orgId,
          title: title || contextSubject,
          sessionTemplate,
          orgSessionTemplateId,
          agentId,
          createdBy: user.id,
          controllerUserId: user.id,
          controlMode: "request",
          status: "active",
          visibility: "internal_only",
          generalAccess,
          teamAccessRole,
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
          orgId,
          templateId: sessionTemplate,
          subject:
            contextSubject || SESSION_TEMPLATES[sessionTemplate].defaultTitle,
        });
      }
    } else if (orgSessionTemplateId) {
      const custom = await getOrgSessionTemplate(orgId, orgSessionTemplateId);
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
