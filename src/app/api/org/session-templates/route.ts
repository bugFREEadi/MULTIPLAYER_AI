import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import {
  createOrgSessionTemplate,
  listOrgSessionTemplates,
} from "@/lib/org-session-templates";

/**
 * GET /api/org/session-templates — list custom session types for the org.
 * POST — create a custom session type.
 */
export async function GET() {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const templates = await listOrgSessionTemplates(orgId);
    return Response.json({ templates });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      description?: unknown;
      fields?: unknown;
      slug?: unknown;
    } | null;

    if (!body || typeof body.name !== "string") {
      return Response.json({ error: "name is required" }, { status: 400 });
    }

    const template = await createOrgSessionTemplate({
      orgId: orgId,
      createdBy: user.id,
      name: body.name,
      description:
        typeof body.description === "string" ? body.description : null,
      fields: body.fields,
      slug: typeof body.slug === "string" ? body.slug : undefined,
    });

    return Response.json({ template }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
