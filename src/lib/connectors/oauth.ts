import "server-only";

/**
 * OAuth for Linear and Notion. Mirrors the GitHub flow: signed state carrying
 * the org id, code exchange on the server, tokens stored in the encrypted
 * envelope. LIVE-UNVERIFIED until real client credentials are available.
 *
 * Env: LINEAR_CLIENT_ID / LINEAR_CLIENT_SECRET, NOTION_CLIENT_ID / NOTION_CLIENT_SECRET.
 * Redirect URLs: {APP_URL}/api/org/tools/linear/callback and
 *                {APP_URL}/api/org/tools/notion/callback
 */
import { createHash, randomBytes } from "crypto";
import { AuthError } from "@/lib/auth-error";
import { storeConnection } from "@/lib/connectors/core";
import { CONNECTORS } from "@/lib/connectors/types";

export type OAuthConnector = "linear" | "notion";

function appBaseUrl() {
  return (
    process.env.APP_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

function credentials(name: OAuthConnector) {
  const prefix = name.toUpperCase();
  return {
    clientId: process.env[`${prefix}_CLIENT_ID`]?.trim() || null,
    clientSecret: process.env[`${prefix}_CLIENT_SECRET`]?.trim() || null,
  };
}

export function oauthConfigured(name: OAuthConnector) {
  const { clientId, clientSecret } = credentials(name);
  return Boolean(clientId && clientSecret);
}

export function oauthCallbackUrl(name: OAuthConnector) {
  return `${appBaseUrl()}/api/org/tools/${name}/callback`;
}

function stateSecret(name: OAuthConnector) {
  return (
    credentials(name).clientSecret ||
    process.env.TOOL_AUTH_ENCRYPTION_KEY ||
    "dev"
  );
}

export function createOAuthState(name: OAuthConnector, orgId: string): string {
  const nonce = randomBytes(16).toString("hex");
  const payload = `${name}.${orgId}.${nonce}`;
  const sig = createHash("sha256")
    .update(`${payload}.${stateSecret(name)}`)
    .digest("hex")
    .slice(0, 24);
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

export function parseOAuthState(name: OAuthConnector, state: string): { orgId: string } {
  let decoded: string;
  try {
    decoded = Buffer.from(state, "base64url").toString("utf8");
  } catch {
    throw new AuthError("Invalid OAuth state", 400);
  }
  const parts = decoded.split(".");
  if (parts.length !== 4 || parts[0] !== name) {
    throw new AuthError("Invalid OAuth state", 400);
  }
  const [, orgId, nonce, sig] = parts;
  const expected = createHash("sha256")
    .update(`${name}.${orgId}.${nonce}.${stateSecret(name)}`)
    .digest("hex")
    .slice(0, 24);
  if (sig !== expected) {
    throw new AuthError("Invalid OAuth state signature", 400);
  }
  return { orgId };
}

export function buildAuthorizeUrl(name: OAuthConnector, orgId: string): string {
  const { clientId } = credentials(name);
  if (!clientId || !oauthConfigured(name)) {
    const prefix = name.toUpperCase();
    throw new AuthError(
      `${CONNECTORS[name].label} sign-in is not configured — set ${prefix}_CLIENT_ID and ${prefix}_CLIENT_SECRET`,
      503
    );
  }
  const state = createOAuthState(name, orgId);
  if (name === "linear") {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: oauthCallbackUrl(name),
      response_type: "code",
      scope: CONNECTORS.linear.scopes.join(","),
      state,
      prompt: "consent",
    });
    return `https://linear.app/oauth/authorize?${params.toString()}`;
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: oauthCallbackUrl(name),
    response_type: "code",
    owner: "user",
    state,
  });
  return `https://api.notion.com/v1/oauth/authorize?${params.toString()}`;
}

export async function completeOAuth(opts: {
  name: OAuthConnector;
  code: string;
  state: string;
  expectedOrgId: string;
}): Promise<{ label: string }> {
  const { orgId } = parseOAuthState(opts.name, opts.state);
  if (orgId !== opts.expectedOrgId) {
    throw new AuthError("OAuth state org mismatch", 403);
  }
  const { clientId, clientSecret } = credentials(opts.name);
  if (!clientId || !clientSecret) {
    throw new AuthError(`${CONNECTORS[opts.name].label} sign-in is not configured`, 503);
  }

  if (opts.name === "linear") {
    const tokenRes = await fetch("https://api.linear.app/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: opts.code,
        redirect_uri: oauthCallbackUrl("linear"),
        client_id: clientId,
        client_secret: clientSecret,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const token = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenRes.ok || !token.access_token) {
      throw new AuthError(token.error_description || token.error || "Linear sign-in failed", 400);
    }
    const viewerRes = await fetch("https://api.linear.app/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.access_token}`,
      },
      body: JSON.stringify({ query: "{ viewer { name } organization { name } }" }),
      signal: AbortSignal.timeout(10000),
    });
    const viewer = (await viewerRes.json().catch(() => ({}))) as {
      data?: { viewer?: { name?: string }; organization?: { name?: string } };
    };
    const label =
      viewer.data?.organization?.name || viewer.data?.viewer?.name || "Linear workspace";
    await storeConnection({
      orgId,
      name: "linear",
      auth: { access_token: token.access_token, account_label: label },
      grantedScopes: token.scope ? token.scope.split(/[ ,]+/).filter(Boolean) : CONNECTORS.linear.scopes,
    });
    return { label };
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const tokenRes = await fetch("https://api.notion.com/v1/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${basic}`,
    },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code: opts.code,
      redirect_uri: oauthCallbackUrl("notion"),
    }),
    signal: AbortSignal.timeout(10000),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    workspace_name?: string;
    bot_id?: string;
    error?: string;
  };
  if (!tokenRes.ok || !token.access_token) {
    throw new AuthError(token.error || "Notion sign-in failed", 400);
  }
  const label = token.workspace_name || "Notion workspace";
  await storeConnection({
    orgId,
    name: "notion",
    auth: { access_token: token.access_token, bot_id: token.bot_id ?? null, account_label: label },
    grantedScopes: CONNECTORS.notion.scopes,
  });
  return { label };
}

/** Best-effort provider-side revoke before the local disconnect. */
export async function revokeAtProvider(name: OAuthConnector, accessToken: string): Promise<boolean> {
  if (name !== "linear") return false; // Notion has no revoke endpoint; remove the integration in Notion.
  try {
    const res = await fetch("https://api.linear.app/oauth/revoke", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
