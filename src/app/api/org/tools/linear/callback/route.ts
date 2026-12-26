import { jsonError, requireAppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { requireWorkspaceAdmin } from "@/lib/connectors/admin";
import { completeOAuth } from "@/lib/connectors/oauth";

/** GET /api/org/tools/linear/callback?code=&state= */
export async function GET(request: Request) {
  const back = (query: string) => Response.redirect(new URL(`/settings/tools?${query}`, request.url), 302);
  try {
    const user = await requireAppUser();
    const { org } = await requireWorkspaceAdmin(user);
    const { searchParams } = new URL(request.url);
    const oauthError = searchParams.get("error");
    if (oauthError) {
      return back(`error=${encodeURIComponent(searchParams.get("error_description") || oauthError)}`);
    }
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    if (!code || !state) throw new AuthError("Missing code or state", 400);
    const { label } = await completeOAuth({ name: "linear", code, state, expectedOrgId: org.id });
    return back(`connected=linear&login=${encodeURIComponent(label)}`);
  } catch (error) {
    if (error instanceof AuthError) {
      return back(`error=${encodeURIComponent(error.message)}`);
    }
    return jsonError(error);
  }
}
