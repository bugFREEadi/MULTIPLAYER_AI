import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import { buildGithubAuthorizeUrl } from "@/lib/github-oauth";

/** GET /api/org/tools/github/connect — redirect to GitHub OAuth. */
export async function GET() {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const url = buildGithubAuthorizeUrl(orgId);
    return Response.redirect(url, 302);
  } catch (error) {
    return jsonError(error);
  }
}
