import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import { spinUpSessionFromPattern } from "@/lib/patterns";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const { id } = await params;

    let title: string | null = null;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as {
        title?: unknown;
      } | null;
      if (body?.title != null) {
        if (typeof body.title !== "string") {
          return Response.json(
            { error: "title must be a string" },
            { status: 400 }
          );
        }
        title = body.title.trim() || null;
      }
    }

    const { session, pattern } = await spinUpSessionFromPattern({
      orgId: orgId,
      userId: user.id,
      patternId: id,
      title,
    });

    return Response.json({ session, pattern }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
