/**
 * Timeline category colors. Unmapped types fall back to System
 * and log a dev-only warning.
 */

export type TimelineCategoryId =
  | "human"
  | "agent"
  | "control"
  | "checkpoint"
  | "access"
  | "system";

export type TimelineCategory = {
  id: TimelineCategoryId;
  label: string;
  color: string;
  /** dashed left rule + smaller text */
  system: boolean;
};

const COLORS = {
  human: "#141414",
  agent: "#E85D33",
  control: "#B7791F",
  approved: "#2F7D4F",
  denied: "#B42318",
  access: "#3E5C8A",
  system: "#8A8780",
} as const;

/** Every event type the app writes. Prefixes control_* and access_* are also matched. */
const TYPE_CATEGORY: Record<string, TimelineCategoryId> = {
  user_message: "human",
  suggestion: "human",
  suggestion_accepted: "human",
  suggestion_dismissed: "human",

  agent_message: "agent",
  agent_tool_call: "agent",
  manager_brief: "agent",
  delegation_synthesis: "agent",
  task_graph_created: "agent",

  control_granted: "control",
  control_expired: "control",
  control_mode_changed: "control",
  control_requested: "control",
  control_denied: "control",
  control_released: "control",
  control_handed: "control",
  control_revoked: "control",

  checkpoint_raised: "checkpoint",
  checkpoint_resolved: "checkpoint",

  role_change: "access",
  access_revoked: "access",
  session_access_changed: "access",
  access_requested: "access",
  access_request_resolved: "access",
  member_added: "access",
  member_removed: "access",

  handoff_brief: "system",
  session_completed: "system",
  session_reopened: "system",
  playbook_extracted: "system",
  pattern_scaffold: "system",
  template_state: "system",
  template_update: "system",
  related_context: "system",
};

const LABELS: Record<TimelineCategoryId, string> = {
  human: "Human",
  agent: "Agent",
  control: "Control",
  checkpoint: "Checkpoint",
  access: "Access",
  system: "System",
};

function hexToTint(hex: string): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, 0.1)`;
}

function checkpointDenied(payload: Record<string, unknown> | undefined): boolean {
  const status = String(
    payload?.status ?? payload?.resolution ?? payload?.decision ?? ""
  ).toLowerCase();
  if (!status) return true;
  if (/approv|resolv|allow|pass/.test(status) && !/denied|reject/.test(status)) {
    return false;
  }
  return true;
}

export function categorizeTimelineEvent(event: {
  eventType: string;
  actorType?: string | null;
  payload?: Record<string, unknown> | null;
}): TimelineCategory & { tint: string } {
  let id = TYPE_CATEGORY[event.eventType];
  if (!id && event.eventType.startsWith("control_")) id = "control";
  if (!id && event.eventType.startsWith("access_")) id = "access";
  if (!id) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[timeline] unmapped event type", event.eventType);
    }
    id = "system";
  }

  let color: string = COLORS[id === "checkpoint" ? "approved" : id];
  if (id === "checkpoint") {
    const raised = event.eventType === "checkpoint_raised";
    const denied = raised || checkpointDenied(event.payload ?? undefined);
    color = denied ? COLORS.denied : COLORS.approved;
  }

  return {
    id,
    label: LABELS[id],
    color,
    system: id === "system",
    tint: hexToTint(color),
  };
}

export const TIMELINE_LEGEND: Array<{ id: TimelineCategoryId; label: string; color: string }> = [
  { id: "human", label: "Human", color: COLORS.human },
  { id: "agent", label: "Agent", color: COLORS.agent },
  { id: "control", label: "Control", color: COLORS.control },
  { id: "checkpoint", label: "Checkpoint", color: COLORS.approved },
  { id: "access", label: "Access", color: COLORS.access },
  { id: "system", label: "System", color: COLORS.system },
];

export const TIMELINE_TYPE_MAP = TYPE_CATEGORY;
