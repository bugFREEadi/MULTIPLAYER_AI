import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import type { SessionAccess } from "@/lib/sessions/session-access";
import { requireSessionAccess } from "@/lib/sessions/sessions";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function canReadAdminSessionAccess(opts: {
  sessionRole: string | null;
  teamRole: string | null;
  orgKind: string | null;
  isGuest: boolean;
}): boolean {
  if (opts.isGuest) return false;
  if (opts.sessionRole === "owner" || opts.sessionRole === "auditor") return true;
  return (
    opts.orgKind === "team" &&
    (opts.teamRole === "owner" || opts.teamRole === "admin")
  );
}

function dayOrToday(viewedOn?: string): string {
  if (viewedOn == null) return utcDay();
  if (!DAY.test(viewedOn)) {
    throw new AuthError("viewed_on must be YYYY-MM-DD", 400);
  }
  return viewedOn;
}

async function insertView(opts: {
  orgId: string;
  sessionId: string;
  viewerUserId: string;
  viewedOn: string;
}) {
  await db.execute(sql`
    insert into admin_session_views (
      org_id, session_id, viewer_user_id, action, viewed_on
    ) values (
      ${opts.orgId}, ${opts.sessionId}, ${opts.viewerUserId}, 'view', ${opts.viewedOn}::date
    )
    on conflict (session_id, viewer_user_id, viewed_on) where action = 'view'
    do nothing
  `);
}

/**
 * One view per admin per session per UTC day. A failed write is retried
 * once, then the session is still served.
 */
export async function recordAdminView(opts: {
  orgId: string;
  sessionId: string;
  viewerUserId: string;
  viewedOn?: string;
}) {
  const viewedOn = dayOrToday(opts.viewedOn);
  const write = () =>
    insertView({
      orgId: opts.orgId,
      sessionId: opts.sessionId,
      viewerUserId: opts.viewerUserId,
      viewedOn,
    });
  try {
    await write();
  } catch (error) {
    try {
      await write();
    } catch (retryError) {
      console.error(
        "[admin-access] view log failed after retry",
        opts.sessionId,
        opts.viewerUserId,
        retryError ?? error
      );
    }
  }
}

/**
 * Every export is a row. Throws when the row cannot be written so the
 * caller can refuse the file.
 */
export async function recordAdminExport(opts: {
  orgId: string;
  sessionId: string;
  viewerUserId: string;
  failWrite?: boolean;
}) {
  try {
    if (opts.failWrite) {
      throw new Error("admin access log write failed");
    }
    await db.execute(sql`
      insert into admin_session_views (
        org_id, session_id, viewer_user_id, action, viewed_on
      ) values (
        ${opts.orgId},
        ${opts.sessionId},
        ${opts.viewerUserId},
        'export',
        ${utcDay()}::date
      )
    `);
  } catch (error) {
    console.error(
      "[admin-access] export log failed",
      opts.sessionId,
      opts.viewerUserId,
      error
    );
    throw new AuthError("Could not record this export.", 503, {
      code: "admin_access_log_failed",
    });
  }
}

export function devViewDay(request: Request): string | undefined {
  if (process.env.NODE_ENV === "production") return undefined;
  const raw = request.headers.get("x-admin-view-day");
  if (!raw || !DAY.test(raw)) return undefined;
  return raw;
}

export function devFailExportLog(request: Request): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return request.headers.get("x-admin-log-fail") === "1";
}

/** Log only a seatless team Owner/Admin. Everyone else is a no-op. */
export async function maybeRecordTeamAdminView(
  access: SessionAccess,
  viewer: AppUser,
  viewedOn?: string
) {
  if (access.source !== "team_admin") return;
  if (access.orgKind !== "team") return;
  const orgId = access.session?.orgId;
  const sessionId = access.session?.id;
  if (!orgId || !sessionId) return;
  await recordAdminView({
    orgId,
    sessionId,
    viewerUserId: viewer.id,
    viewedOn,
  });
}

export async function maybeRecordTeamAdminExport(
  access: SessionAccess,
  viewer: AppUser,
  failWrite = false
) {
  if (access.source !== "team_admin") return;
  if (access.orgKind !== "team") return;
  const orgId = access.session?.orgId;
  const sessionId = access.session?.id;
  if (!orgId || !sessionId) return;
  await recordAdminExport({
    orgId,
    sessionId,
    viewerUserId: viewer.id,
    failWrite,
  });
}

function rowName(name: string | null, email: string | null): string {
  return name?.trim() || email?.trim() || "Team admin";
}

function asDay(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

type AccessSqlRow = {
  id: string;
  action: string;
  viewed_on: string | Date;
  occurred_at: string | Date | null;
  viewer_name: string | null;
  viewer_email: string | null;
  session_id?: string;
  session_title?: string | null;
};

function sqlRows(result: unknown): AccessSqlRow[] {
  return (
    Array.isArray(result) ? result : (result as { rows: unknown[] }).rows
  ) as AccessSqlRow[];
}

export async function listSessionAdminAccess(sessionId: string) {
  const result = await db.execute(sql`
    select
      v.id,
      v.action,
      v.viewed_on,
      v.occurred_at,
      u.name as viewer_name,
      u.email as viewer_email
    from admin_session_views v
    inner join users u on u.id = v.viewer_user_id
    where v.session_id = ${sessionId}
    order by v.occurred_at desc
  `);
  return sqlRows(result).map((row) => ({
    id: row.id,
    action: row.action,
    viewedOn: asDay(row.viewed_on),
    occurredAt: row.occurred_at
      ? new Date(row.occurred_at).toISOString()
      : null,
    viewerName: rowName(row.viewer_name, row.viewer_email),
  }));
}

export async function listOrgAdminSessionAccess(orgId: string, limit = 50) {
  const result = await db.execute(sql`
    select
      v.id,
      v.action,
      v.viewed_on,
      v.occurred_at,
      v.session_id,
      s.title as session_title,
      u.name as viewer_name,
      u.email as viewer_email
    from admin_session_views v
    inner join users u on u.id = v.viewer_user_id
    inner join sessions s on s.id = v.session_id
    where v.org_id = ${orgId}
    order by v.occurred_at desc
    limit ${limit}
  `);
  return sqlRows(result).map((row) => ({
    id: row.id,
    action: row.action,
    viewedOn: asDay(row.viewed_on),
    occurredAt: row.occurred_at
      ? new Date(row.occurred_at).toISOString()
      : null,
    sessionId: row.session_id ?? "",
    sessionTitle: row.session_title ?? null,
    viewerName: rowName(row.viewer_name, row.viewer_email),
  }));
}

export async function readSessionAdminAccess(opts: {
  user: AppUser;
  sessionId: string;
  guestSessionId?: string | null;
}) {
  const { access, membership } = await requireSessionAccess(
    opts.user,
    opts.sessionId,
    opts.guestSessionId
  );
  const allowed = canReadAdminSessionAccess({
    sessionRole: membership.role,
    teamRole: access.teamRole,
    orgKind: access.orgKind,
    isGuest: Boolean(opts.guestSessionId) || Boolean(membership.isGuest),
  });
  if (!allowed) {
    throw new AuthError("Forbidden", 403);
  }
  return listSessionAdminAccess(opts.sessionId);
}
