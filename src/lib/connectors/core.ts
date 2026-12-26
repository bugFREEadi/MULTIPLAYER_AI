import "server-only";

/**
 * Common connector plumbing: connection lookup, the one HTTP path every
 * connector uses, and the state columns on connected_tools
 * (last_error, rate_limited_until, revoked_at). Tokens never leave the
 * encrypted auth_config envelope; this module only decrypts in memory.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { connectedTools } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import { decryptJson, encryptJson, isEncryptedEnvelope } from "@/lib/crypto-secrets";
import { ensureOrgTool, type ConnectedToolRow } from "@/lib/tool-mesh";
import { CONNECTORS, type ConnectorName } from "@/lib/connectors/types";

export type ConnectorConnection = {
  tool: ConnectedToolRow;
  name: ConnectorName;
  /** Decrypted auth; `demo: true` means recorded fixtures instead of HTTP. */
  auth: Record<string, unknown>;
  demo: boolean;
  settings: Record<string, unknown>;
};

export class ConnectorError extends Error {
  kind: "not_connected" | "rate_limited" | "revoked" | "http" | "network" | "invalid";
  status: number | null;
  constructor(
    kind: ConnectorError["kind"],
    message: string,
    status: number | null = null
  ) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export async function getConnection(
  orgId: string,
  name: ConnectorName
): Promise<ConnectorConnection | null> {
  const [tool] = await db
    .select()
    .from(connectedTools)
    .where(and(eq(connectedTools.orgId, orgId), eq(connectedTools.toolName, name)))
    .limit(1);
  if (!tool || tool.status !== "active" || tool.revokedAt) return null;
  if (!isEncryptedEnvelope(tool.authConfig)) return null;
  let auth: Record<string, unknown>;
  try {
    auth = decryptJson(tool.authConfig);
  } catch {
    return null;
  }
  if (auth.placeholder === true) return null;
  return {
    tool,
    name,
    auth,
    demo: auth.demo === true,
    settings:
      tool.settings && typeof tool.settings === "object"
        ? (tool.settings as Record<string, unknown>)
        : {},
  };
}

export async function requireConnection(orgId: string, name: ConnectorName) {
  const connection = await getConnection(orgId, name);
  if (!connection) {
    throw new ConnectorError(
      "not_connected",
      `${CONNECTORS[name].label} is not connected for this workspace`
    );
  }
  return connection;
}

/** Replace the credentials for a connector and mark it active. */
export async function storeConnection(opts: {
  orgId: string;
  name: ConnectorName;
  auth: Record<string, unknown>;
  grantedScopes: string[];
}): Promise<ConnectedToolRow> {
  const existing = await ensureOrgTool(opts.orgId, opts.name);
  const [updated] = await db
    .update(connectedTools)
    .set({
      authConfig: encryptJson({ ...opts.auth, connected_at: new Date().toISOString() }),
      status: "active",
      grantedScopes: opts.grantedScopes,
      lastError: null,
      lastErrorAt: null,
      rateLimitedUntil: null,
      revokedAt: null,
    })
    .where(eq(connectedTools.id, existing.id))
    .returning();
  return updated;
}

/** Demo connections use recorded fixtures. Only offered while mock AI is on. */
export async function storeDemoConnection(orgId: string, name: ConnectorName) {
  return storeConnection({
    orgId,
    name,
    auth: { demo: true, account_label: `Demo ${CONNECTORS[name].label}` },
    grantedScopes: CONNECTORS[name].scopes,
  });
}

export async function updateConnectorSettings(opts: {
  orgId: string;
  toolId: string;
  settings: Record<string, unknown>;
}): Promise<ConnectedToolRow> {
  const [updated] = await db
    .update(connectedTools)
    .set({ settings: opts.settings })
    .where(and(eq(connectedTools.id, opts.toolId), eq(connectedTools.orgId, opts.orgId)))
    .returning();
  if (!updated) throw new AuthError("Tool not found", 404);
  return updated;
}

async function recordError(toolId: string, message: string) {
  await db
    .update(connectedTools)
    .set({ lastError: message.slice(0, 1000), lastErrorAt: new Date() })
    .where(eq(connectedTools.id, toolId));
}

async function recordRateLimit(toolId: string, until: Date) {
  await db
    .update(connectedTools)
    .set({ rateLimitedUntil: until })
    .where(eq(connectedTools.id, toolId));
}

async function recordRevoked(toolId: string, message: string) {
  await db
    .update(connectedTools)
    .set({ revokedAt: new Date(), lastError: message.slice(0, 1000), lastErrorAt: new Date() })
    .where(eq(connectedTools.id, toolId));
}

export async function clearConnectorState(toolId: string) {
  await db
    .update(connectedTools)
    .set({ lastError: null, lastErrorAt: null, rateLimitedUntil: null })
    .where(eq(connectedTools.id, toolId));
}

function retryAfterDate(res: Response): Date {
  const header = res.headers.get("retry-after");
  const seconds = header ? Number(header) : NaN;
  const wait = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) : 60;
  return new Date(Date.now() + wait * 1000);
}

/**
 * The single HTTP path for connectors. Honors an active rate-limit window,
 * records 429 / 401 / other failures on the tool row, and times out.
 */
export async function connectorRequest(
  connection: ConnectorConnection,
  url: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { tool } = connection;
  if (tool.rateLimitedUntil && tool.rateLimitedUntil.getTime() > Date.now()) {
    throw new ConnectorError(
      "rate_limited",
      `${CONNECTORS[connection.name].label} is rate limited until ${tool.rateLimitedUntil.toISOString()}`,
      429
    );
  }
  const { timeoutMs = 8000, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Network error";
    await recordError(tool.id, message);
    throw new ConnectorError("network", message);
  }
  if (res.status === 429) {
    const until = retryAfterDate(res);
    await recordRateLimit(tool.id, until);
    throw new ConnectorError(
      "rate_limited",
      `${CONNECTORS[connection.name].label} asked us to slow down`,
      429
    );
  }
  if (res.status === 401 || (res.status === 403 && connection.name !== "slack")) {
    await recordRevoked(tool.id, `Access was revoked (${res.status})`);
    throw new ConnectorError(
      "revoked",
      `${CONNECTORS[connection.name].label} access was revoked. Reconnect to continue.`,
      res.status
    );
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const message = `${CONNECTORS[connection.name].label} request failed (${res.status})${
      text ? `: ${text.slice(0, 200)}` : ""
    }`;
    await recordError(tool.id, message);
    throw new ConnectorError("http", message, res.status);
  }
  if (tool.lastError) await clearConnectorState(tool.id);
  return res;
}

/** Hosts a webhook may point at. Local targets are allowed outside production. */
export function isAllowedWebhookUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === "https:" && url.hostname === "hooks.slack.com") return true;
  if (process.env.NODE_ENV !== "production") {
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    );
  }
  return false;
}
