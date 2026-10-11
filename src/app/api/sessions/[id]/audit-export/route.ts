import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { jsonError, requireActor } from "@/lib/auth";
import { eventAuditSummary, toAuditCsv } from "@/lib/audit-csv";
import {
  devFailExportLog,
  maybeRecordTeamAdminExport,
} from "@/lib/sessions/admin-access-log";
import { listSessionEvents } from "@/lib/sessions/events";
import { requireSessionAccess } from "@/lib/sessions/sessions";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** GET /api/sessions/:id/audit-export — CSV of the session event log. */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { id: sessionId } = await context.params;
    const actor = await requireActor({ sessionId });
    const { access } = await requireSessionAccess(
      actor.user,
      sessionId,
      actor.guestSessionId
    );
    await maybeRecordTeamAdminExport(
      access,
      actor.user,
      devFailExportLog(request)
    );
    const events = await listSessionEvents(sessionId, 0);
    const actorIds = [
      ...new Set(
        events
          .map((event) => event.actorId)
          .filter((id): id is string => typeof id === "string")
      ),
    ];
    const people =
      actorIds.length === 0
        ? []
        : await db
            .select({
              id: users.id,
              name: users.name,
              email: users.email,
            })
            .from(users)
            .where(inArray(users.id, actorIds));
    const byId = new Map(people.map((person) => [person.id, person]));
    const csv = toAuditCsv(
      events.map((event) => {
        const person = event.actorId ? byId.get(event.actorId) : undefined;
        const actorLabel =
          person?.name?.trim() ||
          person?.email?.trim() ||
          event.actorType ||
          "";
        const payload =
          event.payload &&
          typeof event.payload === "object" &&
          !Array.isArray(event.payload)
            ? (event.payload as Record<string, unknown>)
            : {};
        return {
          timestamp: event.createdAt
            ? new Date(event.createdAt).toISOString()
            : "",
          actor: actorLabel,
          eventType: event.eventType,
          summary: eventAuditSummary(event.eventType, payload),
        };
      })
    );
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="session-${sessionId}-audit.csv"`,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
