import { jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import { appendSessionEvent } from "@/lib/sessions/events";
import {
  getOrgSessionTemplate,
  type OrgTemplateFieldDef,
} from "@/lib/org-session-templates";
import { requireSessionPermission } from "@/lib/rbac";
import {
  getSessionTemplate,
  isSessionTemplateId,
} from "@/lib/sessions/session-templates";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * POST /api/sessions/:id/template-updates
 * Body: { field, action, value } — append-only template_update event.
 * Supports built-in sessionTemplate and org custom orgSessionTemplateId.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const { id: sessionId } = await context.params;
    const { session } = await requireSessionPermission(
      user,
      sessionId,
      "user_message.write"
    );

    const body = (await request.json().catch(() => null)) as {
      field?: unknown;
      action?: unknown;
      value?: unknown;
    } | null;

    if (!body || typeof body.field !== "string" || !body.field.trim()) {
      return Response.json({ error: "field is required" }, { status: 400 });
    }
    if (
      body.action !== "add" &&
      body.action !== "add_item" &&
      body.action !== "remove" &&
      body.action !== "set" &&
      body.action !== "toggle_done"
    ) {
      return Response.json(
        { error: "action must be add | add_item | remove | set | toggle_done" },
        { status: 400 }
      );
    }

    let templateKey: string;
    let allowedFields: Set<string>;

    if (session.orgSessionTemplateId) {
      const custom = await getOrgSessionTemplate(
        session.orgId ?? orgId,
        session.orgSessionTemplateId
      );
      if (!custom) {
        return Response.json(
          { error: "Org session template not found" },
          { status: 400 }
        );
      }
      const fieldDefs = custom.fields as OrgTemplateFieldDef[];
      allowedFields = new Set(fieldDefs.map((f) => f.key));
      templateKey = `custom:${custom.id}`;
    } else if (
      session.sessionTemplate &&
      isSessionTemplateId(session.sessionTemplate)
    ) {
      const def = getSessionTemplate(session.sessionTemplate);
      if (!def) {
        return Response.json({ error: "Unknown template" }, { status: 400 });
      }
      const panelIds = new Set(def.panels.map((p) => p.id));
      allowedFields = new Set([
        ...panelIds,
        ...Object.keys(def.initialFields),
      ]);
      templateKey = session.sessionTemplate;
    } else {
      return Response.json(
        { error: "Session has no template" },
        { status: 400 }
      );
    }

    if (!allowedFields.has(body.field)) {
      return Response.json(
        { error: `field "${body.field}" is not part of this template` },
        { status: 400 }
      );
    }

    const event = await appendSessionEvent({
      sessionId,
      eventType: "template_update",
      actorId: user.id,
      actorType: "human",
      payload: {
        template: templateKey,
        field: body.field,
        action: body.action,
        value: body.value ?? null,
      },
    });

    return Response.json({ event }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
