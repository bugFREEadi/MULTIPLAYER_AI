import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { ActorContext } from "@/lib/auth";
import { roleHasCapability } from "@/lib/permissions";
import { listSessionsForActor } from "@/lib/sessions/sessions";

/**
 * Activity inbox: everything that is waiting on the caller, across the
 * sessions they can already read.
 *
 * Access comes from listSessionsForActor (the shared list), restricted to
 * seat-like sources: an explicit seat (`member`) or a team-visible session
 * (`team`). A seatless team admin (`team_admin`) and guests get nothing here.
 * No access rule is re-stated in SQL; the session id list is the filter.
 *
 * Read-only: no writes to any table.
 */

export type ActivityRow = {
  id: string;
  kind: "checkpoint" | "suggestion" | "access_request" | "task" | "unread";
  sessionId: string;
  sessionTitle: string;
  /** Deep link; event rows point at the event anchor. */
  href: string;
  /** Short, user-facing label. Never message text. */
  title: string;
  detail: string | null;
  createdAt: string | null;
  count?: number;
};

export type ActivityInbox = {
  needsAction: ActivityRow[];
  unread: ActivityRow[];
  counts: {
    needsAction: number;
    unread: number;
    total: number;
  };
};

type ListedSession = {
  id: string;
  title: string | null;
  status: string;
  unreadCount?: number;
  access?: { source?: string; role?: string };
};

function sqlRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: unknown }).rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

function iso(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function titleOf(session: ListedSession) {
  return session.title?.trim() || "Untitled session";
}

function eventHref(sessionId: string, eventId: string) {
  return `/sessions/${sessionId}#event-${eventId}`;
}

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  pilot: "Pilot",
  co_pilot: "Co-Pilot",
  reviewer: "Reviewer",
  observer: "Observer",
  auditor: "Auditor",
};

export async function getActivityInbox(
  actor: ActorContext
): Promise<ActivityInbox> {
  const empty: ActivityInbox = {
    needsAction: [],
    unread: [],
    counts: { needsAction: 0, unread: 0, total: 0 },
  };
  if (actor.guestSessionId) return empty;

  const listed = await listSessionsForActor(actor);
  const sessions = (listed.sessions as ListedSession[]).filter((session) => {
    const source = session.access?.source;
    return source === "member" || source === "team";
  });
  if (sessions.length === 0) return empty;

  const byId = new Map(sessions.map((s) => [s.id, s] as const));
  const userId = actor.user.id;

  // Only active sessions can take an action. Completed sessions still count
  // for unread (view-state), never for "needs my action".
  const actionable = sessions.filter((s) => s.status !== "completed");
  const idsForActions = actionable.map((s) => s.id);
  const idList =
    idsForActions.length > 0
      ? sql.join(
          idsForActions.map((id) => sql`${id}::uuid`),
          sql`, `
        )
      : null;

  // Which sessions the caller may act on, by role.
  const canResolveSuggestionIn = new Set(
    actionable
      .filter((s) => roleHasCapability(s.access?.role ?? "", "suggestion.resolve"))
      .map((s) => s.id)
  );
  const canApproveAccessIn = new Set(
    actionable
      .filter(
        (s) =>
          s.access?.source === "member" &&
          roleHasCapability(s.access?.role ?? "", "members.invite")
      )
      .map((s) => s.id)
  );

  const [checkpointRows, suggestionRows, accessRows, taskRows] = idList
    ? await Promise.all([
        // Unresolved checkpoints: a raised row with no resolved row pointing at it.
        db.execute<{
          id: string;
          session_id: string;
          policy_name: string | null;
          required_role: string | null;
          created_at: Date | string | null;
        }>(sql`
          select
            r.id,
            r.session_id,
            r.payload->>'policy_name' as policy_name,
            r.payload->>'required_role' as required_role,
            r.created_at
          from session_events r
          where r.session_id in (${idList})
            and r.event_type = 'checkpoint_raised'
            and not exists (
              select 1 from session_events x
              where x.session_id = r.session_id
                and x.event_type = 'checkpoint_resolved'
                and x.payload->>'checkpoint_event_id' = r.id::text
            )
          order by r.created_at desc
          limit 200
        `),
        // Open suggestions: no accepted/dismissed row pointing at them.
        db.execute<{
          id: string;
          session_id: string;
          author: string | null;
          created_at: Date | string | null;
        }>(sql`
          select
            g.id,
            g.session_id,
            u.name as author,
            g.created_at
          from session_events g
          left join users u on u.id = g.actor_id
          where g.session_id in (${idList})
            and g.event_type = 'suggestion'
            and not exists (
              select 1 from session_events x
              where x.session_id = g.session_id
                and x.event_type in ('suggestion_accepted', 'suggestion_dismissed')
                and x.payload->>'suggestion_event_id' = g.id::text
            )
          order by g.created_at desc
          limit 200
        `),
        // Pending access requests on sessions the caller administers.
        db.execute<{
          id: string;
          session_id: string;
          requester: string | null;
          requested_role: string;
          created_at: Date | string | null;
        }>(sql`
          select
            a.id,
            a.session_id,
            u.name as requester,
            a.requested_role,
            a.created_at
          from session_access_requests a
          left join users u on u.id = a.user_id
          where a.session_id in (${idList})
            and a.status = 'pending'
          order by a.created_at desc
          limit 200
        `),
        // Task nodes assigned to the caller that are still open.
        db.execute<{
          id: string;
          session_id: string;
          child_session_id: string | null;
          title: string;
          status: string;
          created_at: Date | string | null;
        }>(sql`
          select
            n.id,
            g.parent_session_id as session_id,
            n.child_session_id,
            n.title,
            n.status,
            n.created_at
          from task_nodes n
          join task_graphs g on g.id = n.task_graph_id
          where g.parent_session_id in (${idList})
            and n.assigned_to_type = 'human'
            and n.assigned_to_id = ${userId}::uuid
            and n.status in ('pending', 'in_progress')
          order by n.created_at desc
          limit 200
        `),
      ])
    : [[], [], [], []];

  const needsAction: ActivityRow[] = [];

  for (const row of sqlRows<{
    id: string;
    session_id: string;
    policy_name: string | null;
    required_role: string | null;
    created_at: Date | string | null;
  }>(checkpointRows)) {
    const session = byId.get(row.session_id);
    if (!session) continue;
    const role = session.access?.role ?? "";
    // Same rule as resolveCheckpoint: exact role match, never Observer/Auditor.
    if (role === "observer" || role === "auditor") continue;
    if (!row.required_role || row.required_role !== role) continue;
    needsAction.push({
      id: row.id,
      kind: "checkpoint",
      sessionId: row.session_id,
      sessionTitle: titleOf(session),
      href: eventHref(row.session_id, row.id),
      title: row.policy_name?.trim() || "Checkpoint",
      detail: `Waiting for a ${ROLE_LABEL[role] ?? role} decision`,
      createdAt: iso(row.created_at),
    });
  }

  for (const row of sqlRows<{
    id: string;
    session_id: string;
    author: string | null;
    created_at: Date | string | null;
  }>(suggestionRows)) {
    if (!canResolveSuggestionIn.has(row.session_id)) continue;
    const session = byId.get(row.session_id);
    if (!session) continue;
    needsAction.push({
      id: row.id,
      kind: "suggestion",
      sessionId: row.session_id,
      sessionTitle: titleOf(session),
      href: eventHref(row.session_id, row.id),
      title: "Suggestion to review",
      detail: row.author?.trim() ? `From ${row.author.trim()}` : null,
      createdAt: iso(row.created_at),
    });
  }

  for (const row of sqlRows<{
    id: string;
    session_id: string;
    requester: string | null;
    requested_role: string;
    created_at: Date | string | null;
  }>(accessRows)) {
    if (!canApproveAccessIn.has(row.session_id)) continue;
    const session = byId.get(row.session_id);
    if (!session) continue;
    const who = row.requester?.trim() || "Someone";
    const asRole = ROLE_LABEL[row.requested_role] ?? row.requested_role;
    needsAction.push({
      id: row.id,
      kind: "access_request",
      sessionId: row.session_id,
      sessionTitle: titleOf(session),
      href: `/sessions/${row.session_id}`,
      title: "Access request",
      detail: `${who} asked to join as ${asRole}`,
      createdAt: iso(row.created_at),
    });
  }

  for (const row of sqlRows<{
    id: string;
    session_id: string;
    child_session_id: string | null;
    title: string;
    status: string;
    created_at: Date | string | null;
  }>(taskRows)) {
    const session = byId.get(row.session_id);
    if (!session) continue;
    const target =
      row.child_session_id && byId.has(row.child_session_id)
        ? row.child_session_id
        : row.session_id;
    needsAction.push({
      id: row.id,
      kind: "task",
      sessionId: row.session_id,
      sessionTitle: titleOf(session),
      href: `/sessions/${target}`,
      title: row.title.trim() || "Task",
      detail: row.status === "in_progress" ? "In progress" : "Assigned to you",
      createdAt: iso(row.created_at),
    });
  }

  needsAction.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  const unread: ActivityRow[] = sessions
    .filter((s) => (s.unreadCount ?? 0) > 0)
    .map((s) => ({
      id: s.id,
      kind: "unread" as const,
      sessionId: s.id,
      sessionTitle: titleOf(s),
      href: `/sessions/${s.id}`,
      title: titleOf(s),
      detail: `${s.unreadCount} new`,
      createdAt: null,
      count: s.unreadCount,
    }));

  return {
    needsAction,
    unread,
    counts: {
      needsAction: needsAction.length,
      unread: unread.length,
      total: needsAction.length + unread.length,
    },
  };
}
