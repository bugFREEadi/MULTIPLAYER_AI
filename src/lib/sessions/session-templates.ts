/**
 * Session template registry — Feature 1.10 / Step 15 (+ expanded built-ins).
 * Plain config object (not a DB table). Safe for client + server imports.
 *
 * Session type = structured canvas/fields on the shared timeline.
 * Pattern (/settings/patterns) = agents + checkpoints scaffold — different concept.
 *
 * Context Spine (related GitHub context): only templates with
 * `relatedContext: true` seed related_context on create.
 */

export const SESSION_TEMPLATE_IDS = [
  "incident_response",
  "architecture_decision",
  "bug_triage",
  "post_mortem",
  "code_review",
  "product_decision",
  "competitive_research",
  "legal_review",
  "client_deliverable",
] as const;

export type SessionTemplateId = (typeof SESSION_TEMPLATE_IDS)[number];

export type SessionTemplatePanelKind =
  | "string_list"
  | "checklist"
  | "option_list"
  | "text";

export type SessionTemplateDefinition = {
  id: SessionTemplateId;
  label: string;
  description: string;
  defaultTitle: string;
  /** When true, seed Context Spine related_context on session create. */
  relatedContext: boolean;
  panels: Array<{
    id: string;
    label: string;
    kind: SessionTemplatePanelKind;
  }>;
  initialFields: Record<string, unknown>;
};

export const SESSION_TEMPLATES: Record<
  SessionTemplateId,
  SessionTemplateDefinition
> = {
  incident_response: {
    id: "incident_response",
    label: "Incident response",
    description:
      "Coordinate an outage or incident with impacted services and mitigations.",
    defaultTitle: "Incident",
    relatedContext: true,
    panels: [
      { id: "impacted_services", label: "Impacted services", kind: "string_list" },
      {
        id: "mitigation_checklist",
        label: "Mitigation checklist",
        kind: "checklist",
      },
    ],
    initialFields: {
      impacted_services: [] as string[],
      mitigation_checklist: [] as Array<{
        id: string;
        text: string;
        done: boolean;
      }>,
      severity: null as string | null,
    },
  },
  architecture_decision: {
    id: "architecture_decision",
    label: "Architecture decision",
    description:
      "Compare options against constraints and capture a recommendation.",
    defaultTitle: "Architecture decision",
    relatedContext: true,
    panels: [
      { id: "decision_options", label: "Decision options", kind: "option_list" },
      { id: "constraints", label: "Constraints", kind: "string_list" },
    ],
    initialFields: {
      decision_options: [] as Array<{
        id: string;
        title: string;
        notes: string;
      }>,
      constraints: [] as string[],
      recommended_option_id: null as string | null,
    },
  },
  bug_triage: {
    id: "bug_triage",
    label: "Bug triage",
    description: "Reproduce, prioritize, and assign ownership for a defect.",
    defaultTitle: "Bug triage",
    relatedContext: false,
    panels: [
      { id: "repro_steps", label: "Repro steps", kind: "string_list" },
      { id: "severity", label: "Severity notes", kind: "text" },
      {
        id: "triage_checklist",
        label: "Triage checklist",
        kind: "checklist",
      },
    ],
    initialFields: {
      repro_steps: [] as string[],
      severity: "",
      triage_checklist: [] as Array<{ id: string; text: string; done: boolean }>,
    },
  },
  post_mortem: {
    id: "post_mortem",
    label: "Post-mortem",
    description: "Timeline, root cause, and follow-ups after an incident.",
    defaultTitle: "Post-mortem",
    relatedContext: false,
    panels: [
      { id: "timeline", label: "Timeline", kind: "string_list" },
      { id: "root_cause", label: "Root cause", kind: "text" },
      {
        id: "action_items",
        label: "Action items",
        kind: "checklist",
      },
    ],
    initialFields: {
      timeline: [] as string[],
      root_cause: "",
      action_items: [] as Array<{ id: string; text: string; done: boolean }>,
    },
  },
  code_review: {
    id: "code_review",
    label: "Code review",
    description: "Track review goals, blockers, and decisions for a change set.",
    defaultTitle: "Code review",
    relatedContext: false,
    panels: [
      { id: "review_goals", label: "Review goals", kind: "string_list" },
      { id: "open_questions", label: "Open questions", kind: "string_list" },
      {
        id: "must_fix",
        label: "Must-fix",
        kind: "checklist",
      },
    ],
    initialFields: {
      review_goals: [] as string[],
      open_questions: [] as string[],
      must_fix: [] as Array<{ id: string; text: string; done: boolean }>,
    },
  },
  product_decision: {
    id: "product_decision",
    label: "Product decision",
    description: "Frame options, tradeoffs, and a clear recommendation.",
    defaultTitle: "Product decision",
    relatedContext: false,
    panels: [
      { id: "options", label: "Options", kind: "option_list" },
      { id: "tradeoffs", label: "Tradeoffs", kind: "string_list" },
      { id: "recommendation", label: "Recommendation", kind: "text" },
    ],
    initialFields: {
      options: [] as Array<{ id: string; title: string; notes: string }>,
      tradeoffs: [] as string[],
      recommendation: "",
      recommended_option_id: null as string | null,
    },
  },
  competitive_research: {
    id: "competitive_research",
    label: "Competitive research",
    description: "Compare competitors and capture positioning notes.",
    defaultTitle: "Competitive research",
    relatedContext: false,
    panels: [
      { id: "competitors", label: "Competitors", kind: "string_list" },
      { id: "differentiators", label: "Differentiators", kind: "string_list" },
      { id: "summary", label: "Summary", kind: "text" },
    ],
    initialFields: {
      competitors: [] as string[],
      differentiators: [] as string[],
      summary: "",
    },
  },
  legal_review: {
    id: "legal_review",
    label: "Legal review",
    description: "Track clauses, risks, and required approvals.",
    defaultTitle: "Legal review",
    relatedContext: false,
    panels: [
      { id: "clauses", label: "Clauses / sections", kind: "string_list" },
      { id: "risks", label: "Risks", kind: "string_list" },
      {
        id: "approvals",
        label: "Approvals",
        kind: "checklist",
      },
    ],
    initialFields: {
      clauses: [] as string[],
      risks: [] as string[],
      approvals: [] as Array<{ id: string; text: string; done: boolean }>,
    },
  },
  client_deliverable: {
    id: "client_deliverable",
    label: "Client deliverable",
    description: "Scope, deliverables, and acceptance criteria for client work.",
    defaultTitle: "Client deliverable",
    relatedContext: false,
    panels: [
      { id: "scope", label: "Scope", kind: "text" },
      { id: "deliverables", label: "Deliverables", kind: "string_list" },
      {
        id: "acceptance",
        label: "Acceptance criteria",
        kind: "checklist",
      },
    ],
    initialFields: {
      scope: "",
      deliverables: [] as string[],
      acceptance: [] as Array<{ id: string; text: string; done: boolean }>,
    },
  },
};

export function isSessionTemplateId(value: unknown): value is SessionTemplateId {
  return (
    typeof value === "string" &&
    (SESSION_TEMPLATE_IDS as readonly string[]).includes(value)
  );
}

export function getSessionTemplate(
  id: string | null | undefined
): SessionTemplateDefinition | null {
  if (!id || !isSessionTemplateId(id)) return null;
  return SESSION_TEMPLATES[id];
}

export function listSessionTemplates(): SessionTemplateDefinition[] {
  return SESSION_TEMPLATE_IDS.map((id) => SESSION_TEMPLATES[id]);
}

export function templateUsesRelatedContext(
  id: string | null | undefined
): boolean {
  const def = getSessionTemplate(id);
  return Boolean(def?.relatedContext);
}

/** Fold template_state + template_update events into current structured fields. */
export function deriveTemplateFields(
  templateId: SessionTemplateId,
  events: Array<{ eventType: string; payload: Record<string, unknown> }>
): Record<string, unknown> {
  const def = SESSION_TEMPLATES[templateId];
  return foldTemplateFieldEvents(structuredClone(def.initialFields), events);
}

/** Generic fold used by built-ins and custom org session types. */
export function foldTemplateFieldEvents(
  initialFields: Record<string, unknown>,
  events: Array<{ eventType: string; payload: Record<string, unknown> }>
): Record<string, unknown> {
  let fields: Record<string, unknown> = structuredClone(initialFields);

  for (const event of events) {
    if (event.eventType === "template_state") {
      const next = event.payload.fields;
      if (next && typeof next === "object" && !Array.isArray(next)) {
        fields = { ...fields, ...(next as Record<string, unknown>) };
      }
      continue;
    }
    if (event.eventType !== "template_update") continue;

    const field = event.payload.field;
    if (typeof field !== "string") continue;
    const action = event.payload.action;
    const value = event.payload.value;

    if (action === "set") {
      fields[field] = value;
      continue;
    }

    if (action === "add" && typeof value === "string") {
      const list = Array.isArray(fields[field])
        ? [...(fields[field] as unknown[])]
        : [];
      list.push(value);
      fields[field] = list;
      continue;
    }

    if (action === "add_item" && value && typeof value === "object") {
      const list = Array.isArray(fields[field])
        ? [...(fields[field] as unknown[])]
        : [];
      list.push(value);
      fields[field] = list;
      continue;
    }

    if (action === "remove" && typeof value === "string") {
      const list = Array.isArray(fields[field])
        ? [...(fields[field] as unknown[])]
        : [];
      fields[field] = list.filter((item) => {
        if (typeof item === "string") return item !== value;
        if (item && typeof item === "object" && "id" in item) {
          return (item as { id: unknown }).id !== value;
        }
        if (item && typeof item === "object" && "text" in item) {
          return (item as { text: unknown }).text !== value;
        }
        return true;
      });
      continue;
    }

    if (action === "toggle_done" && typeof value === "string") {
      const list = Array.isArray(fields[field])
        ? [...(fields[field] as Array<Record<string, unknown>>)]
        : [];
      fields[field] = list.map((item) =>
        item && item.id === value ? { ...item, done: !item.done } : item
      );
    }
  }

  return fields;
}
