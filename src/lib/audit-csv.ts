export type AuditCsvRow = {
  timestamp: string;
  actor: string;
  eventType: string;
  summary: string;
};

export function eventAuditSummary(
  eventType: string,
  payload: Record<string, unknown> | null
): string {
  const body = payload ?? {};
  if (typeof body.content === "string" && body.content.trim()) {
    return body.content.trim();
  }
  if (typeof body.summary === "string" && body.summary.trim()) {
    return body.summary.trim();
  }
  if (eventType === "session_completed") return "Session marked completed";
  if (eventType === "session_reopened") return "Session reopened";
  if (eventType === "agent_tool_call") {
    const tool = typeof body.tool_name === "string" ? body.tool_name : "tool";
    return `Tool call: ${tool}`;
  }
  return eventType.replaceAll("_", " ");
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export function toAuditCsv(rows: AuditCsvRow[]): string {
  const lines = [
    "timestamp,actor,event_type,summary",
    ...rows.map((row) =>
      [row.timestamp, row.actor, row.eventType, row.summary]
        .map(csvCell)
        .join(",")
    ),
  ];
  return `${lines.join("\n")}\n`;
}
