import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import {
  deleteOrgSessionTemplate,
  updateOrgSessionTemplate,
} from "@/lib/org-session-templates";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/org/session-templates/:id — update name/description/fields.
 * DELETE — remove custom session type.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      description?: unknown;
      fields?: unknown;
    } | null;

    if (!body) {
      return Response.json({ error: "JSON body required" }, { status: 400 });
    }

    const template = await updateOrgSessionTemplate({
      orgId: orgId,
      id,
      name: typeof body.name === "string" ? body.name : undefined,
      description:
        body.description !== undefined
          ? typeof body.description === "string"
            ? body.description
            : null
          : undefined,
      fields: body.fields !== undefined ? body.fields : undefined,
    });

    return Response.json({ template });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const { id } = await context.params;
    const template = await deleteOrgSessionTemplate(orgId, id);
    return Response.json({ template });
  } catch (error) {
    return jsonError(error);
  }
}
