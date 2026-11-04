import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  date,
  integer,
  boolean,
  jsonb,
  numeric,
  unique,
  uniqueIndex,
  primaryKey,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/**
 * Foundational schema — Phase 1 Step 1
 * Source: multiplayer-ai-technical-buildguide.md Section 2
 */

/**
 * Workspace container. kind = Personal (solo) or Team organization (shared).
 * Clerk Organizations are NOT used — this is the app-owned org table.
 */
export const orgs = pgTable("orgs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** personal = solo/freelancer; team = shared Team organization */
  kind: text("kind").notNull().default("personal"),
  /** Default General access for new team sessions: private | team. */
  defaultSessionVisibility: text("default_session_visibility")
    .notNull()
    .default("team"),
  createdBy: uuid("created_by").references((): AnyPgColumn => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

/**
 * Org role: Owner · Admin · Member — who manages the Team organization.
 * Distinct from Session role (Owner · Pilot · Co-Pilot · …).
 */
export const orgMemberships = pgTable(
  "org_memberships",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    userId: uuid("user_id")
      .notNull()
      .references((): AnyPgColumn => users.id),
    /** owner | admin | member */
    orgRole: text("org_role").notNull().default("member"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.userId] }),
    index("org_memberships_user_id_idx").on(table.userId),
  ]
);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  clerkId: text("clerk_id").notNull().unique(),
  /**
   * @deprecated Prefer activeOrgId + org_memberships. Kept readable during
   * migration; stop writing after workspace switchover.
   */
  orgId: uuid("org_id").references(() => orgs.id),
  /** Workspace currently being viewed — must be an org the user belongs to. */
  activeOrgId: uuid("active_org_id").references(() => orgs.id),
  name: text("name"),
  email: text("email"),
  /** Throttled presence (at most once / 60s) from the shared actor helper. */
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  /** Set when Path A (invite join) or Path B onboarding finishes. */
  onboardingCompletedAt: timestamp("onboarding_completed_at", {
    withTimezone: true,
  }),
  /** Path B progress: workspace | invite_team | first_session | done */
  onboardingStep: text("onboarding_step"),
  /** When set, first-session tip in session view stays hidden. */
  firstSessionHintDismissedAt: timestamp("first_session_hint_dismissed_at", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").references(() => orgs.id),
  title: text("title"),
  status: text("status").notNull().default("active"),
  sessionTemplate: text("session_template"),
  visibility: text("visibility").notNull().default("internal_only"),
  /**
   * General access (Figma-style). private = invited people only;
   * team = every team member, at team_access_role.
   * Distinct from `visibility` (internal_only | client_facing), which still
   * gates guests and external collaborators.
   */
  generalAccess: text("general_access").notNull().default("private"),
  /** observer | reviewer — default role when general_access is team. */
  teamAccessRole: text("team_access_role").notNull().default("observer"),
  parentSessionId: uuid("parent_session_id").references(
    (): AnyPgColumn => sessions.id
  ),
  forkedFromEventSeq: integer("forked_from_event_seq"),
  /** Bound Agent Fleet agent for this session (Step 17). */
  agentId: uuid("agent_id"),
  /** Pattern Library source — Feature 2.6 / Step 22. */
  workflowPatternId: uuid("workflow_pattern_id").references(
    (): AnyPgColumn => workflowPatterns.id
  ),
  /** Org-defined custom session type (mutually exclusive with built-in sessionTemplate). */
  orgSessionTemplateId: uuid("org_session_template_id").references(
    (): AnyPgColumn => orgSessionTemplates.id
  ),
/**
   * When set (including []), records pattern-attached policy IDs for scaffold UI.
   * Evaluation is always additive: all active org policies apply (Step 10 baseline);
   * attached IDs do not exclude org-wide policies.
   */
  attachedCheckpointPolicyIds: jsonb(
    "attached_checkpoint_policy_ids"
  ).$type<string[] | null>(),
  createdBy: uuid("created_by").references(() => users.id),
  /**
   * Who currently holds the pen (drives the agent). Distinct from role —
   * control actions never rewrite session_members.role.
   */
  controllerUserId: uuid("controller_user_id").references(() => users.id),
  /** open | request | locked — only Owner can change. Default request. */
  controlMode: text("control_mode").notNull().default("request"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const sessionAccessRequests = pgTable(
  "session_access_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    requestedRole: text("requested_role").notNull(),
    status: text("status").notNull().default("pending"),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("session_access_requests_session_status_idx").on(
      table.sessionId,
      table.status
    ),
    index("session_access_requests_user_idx").on(table.userId, table.sessionId),
  ]
);

export const sessionMembers = pgTable(
  "session_members",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role").notNull(),
    isGuest: boolean("is_guest").default(false),
    /** Clerk-authenticated freelancer/contractor — session-only, not org-moved. */
    isExternal: boolean("is_external").default(false),
    guestOrgName: text("guest_org_name"),
    /** SSE connect/heartbeat presence — throttled updates (max once / 30s). */
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    /** Last meaningful action (message, accept, resolve, control). */
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.userId] })]
);

/**
 * Pending / resolved control handoff requests (Request mode).
 * requester_user_id / resolved_by_user_id must be (or have been) session members.
 */
export const controlRequests = pgTable(
  "control_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    requesterUserId: uuid("requester_user_id")
      .notNull()
      .references(() => users.id),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("control_requests_session_id_status_idx").on(
      table.sessionId,
      table.status
    ),
    index("control_requests_session_id_requester_idx").on(
      table.sessionId,
      table.requesterUserId
    ),
  ]
);

export const sessionEvents = pgTable(
  "session_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    sequenceNumber: integer("sequence_number").notNull(),
    eventType: text("event_type").notNull(),
    actorId: uuid("actor_id").references(() => users.id),
    actorType: text("actor_type").notNull(),
    payload: jsonb("payload").notNull(),
    tokenUsage: jsonb("token_usage"),
    costUsd: numeric("cost_usd"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique("session_events_session_id_sequence_number_unique").on(
      table.sessionId,
      table.sequenceNumber
    ),
    index("session_events_session_id_sequence_number_idx").on(
      table.sessionId,
      table.sequenceNumber
    ),
  ]
);

/**
 * Org checkpoint policies — Feature 1.3 / Step 10.
 * Evaluated by the single policy evaluator before agent actions.
 */
export const checkpointPolicies = pgTable(
  "checkpoint_policies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    name: text("name").notNull(),
    triggerType: text("trigger_type").notNull(),
    triggerConfig: jsonb("trigger_config").notNull(),
    requiredRole: text("required_role").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("checkpoint_policies_org_id_active_idx").on(table.orgId, table.active),
  ]
);

/**
 * Human-authored merge audit trail — Feature 1.4 / Step 11.
 * Does not auto-merge event content; records the decision only.
 */
export const branchMerges = pgTable("branch_merges", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceSessionId: uuid("source_session_id")
    .notNull()
    .references(() => sessions.id),
  targetSessionId: uuid("target_session_id")
    .notNull()
    .references(() => sessions.id),
  mergedBy: uuid("merged_by").references(() => users.id),
  mergeSummary: text("merge_summary"),
  rejectedBranches: uuid("rejected_branches").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

/**
 * Org monthly budget guardrails — Feature 1.8 / Step 13.
 * soft_locked / alert_active are maintained by the spend-check job (and
 * also derived live on write paths so soft-lock does not wait for cron).
 */
export const budgetLimits = pgTable("budget_limits", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => orgs.id),
  monthlyLimitUsd: numeric("monthly_limit_usd").notNull(),
  alertThresholdPct: integer("alert_threshold_pct").notNull().default(80),
  softLocked: boolean("soft_locked").notNull().default(false),
  alertActive: boolean("alert_active").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

/**
 * Org tool connectors — Feature 1.9 / Step 14.
 * auth_config stores AES-GCM ciphertext envelope (never raw tokens).
 */
export const connectedTools = pgTable(
  "connected_tools",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    toolName: text("tool_name").notNull(),
    authConfig: jsonb("auth_config").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    /** Non-secret connector configuration (migration 0028). */
    settings: jsonb("settings").notNull().default({}),
    grantedScopes: text("granted_scopes").array(),
    lastError: text("last_error"),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
    rateLimitedUntil: timestamp("rate_limited_until", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    unique("connected_tools_org_id_tool_name_unique").on(
      table.orgId,
      table.toolName
    ),
    index("connected_tools_org_id_idx").on(table.orgId),
  ]
);

/**
 * Tool invocation permissions — Feature 1.9 / Step 14, scoped per-agent in Step 17.
 * agent_id null = org-default permission for the tool.
 * Uniqueness: one org-default row + one row per (org, tool, agent) — enforced in SQL migration.
 */
export const agentToolPermissions = pgTable(
  "agent_tool_permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    agentId: uuid("agent_id"),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => connectedTools.id),
    permission: text("permission").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("agent_tool_permissions_org_id_idx").on(table.orgId)]
);

/**
 * Agent Fleet registry — Feature 2.4 / Step 17.
 */
export const agents = pgTable(
  "agents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    name: text("name").notNull(),
    version: text("version").notNull(),
    modelProvider: text("model_provider").notNull(),
    modelId: text("model_id").notNull(),
    systemPrompt: text("system_prompt"),
    ownerId: uuid("owner_id").references(() => users.id),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("agents_org_id_status_idx").on(table.orgId, table.status)]
);

/**
 * Per-turn agent execution records — Feature 2.4 / Step 17.
 * outcome: success | failure | escalated (e.g. checkpoint pause).
 */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    outcome: text("outcome"),
  },
  (table) => [
    index("agent_runs_agent_id_idx").on(table.agentId),
    index("agent_runs_session_id_idx").on(table.sessionId),
  ]
);

/**
 * Team AI Memory facts — Feature 2.1 / Step 18.
 * scope: company | team | project | personal
 * status: pending | curated | rejected
 *
 * embedding: float[1536] stored as jsonb for now — host Postgres lacks the
 * `vector` extension. When pgvector is available, migrate to vector(1536) +
 * HNSW; retrieval API stays the same.
 */
export const memoryFacts = pgTable(
  "memory_facts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    scope: text("scope").notNull(),
    scopeId: uuid("scope_id"),
    fact: text("fact").notNull(),
    embedding: jsonb("embedding").$type<number[]>(),
    sourceSessionId: uuid("source_session_id").references(() => sessions.id),
    sourceEventSeq: integer("source_event_seq"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("memory_facts_org_id_status_idx").on(table.orgId, table.status),
    index("memory_facts_source_session_id_idx").on(table.sourceSessionId),
  ]
);

/**
 * Delegation / Manager Agent — Feature 2.3 / Step 19.
 * Postgres is source of truth; Inngest only drives transitions.
 * status: planning | in_progress | completed
 */
export const taskGraphs = pgTable(
  "task_graphs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentSessionId: uuid("parent_session_id")
      .notNull()
      .references(() => sessions.id),
    goal: text("goal").notNull(),
    status: text("status").notNull().default("planning"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("task_graphs_parent_session_id_idx").on(table.parentSessionId),
  ]
);

/**
 * Nodes in a task graph.
 * assigned_to_type: agent | human
 * status: pending | in_progress | completed | blocked
 * depends_on: other task_node ids that must complete first
 */
export const taskNodes = pgTable(
  "task_nodes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskGraphId: uuid("task_graph_id")
      .notNull()
      .references(() => taskGraphs.id),
    title: text("title").notNull(),
    assignedToType: text("assigned_to_type").notNull(),
    assignedToId: uuid("assigned_to_id"),
    childSessionId: uuid("child_session_id").references(() => sessions.id),
    dependsOn: uuid("depends_on").array().notNull().default([]),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("task_nodes_task_graph_id_idx").on(table.taskGraphId)]
);

/**
 * Pattern Library — Feature 2.6 / Step 22.
 * Manually authored here; Step 23 playbook extraction populates
 * created_from_session_id on the same table.
 * steps: ordered { agent_id?, role?, checkpoint_policy_id?, label? }
 */
export const workflowPatterns = pgTable(
  "workflow_patterns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    name: text("name").notNull(),
    steps: jsonb("steps")
      .$type<
        Array<{
          agent_id?: string | null;
          role?: string | null;
          checkpoint_policy_id?: string | null;
          label?: string | null;
        }>
      >()
      .notNull(),
    createdFromSessionId: uuid("created_from_session_id").references(
      () => sessions.id
    ),
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [index("workflow_patterns_org_id_idx").on(table.orgId)]
);

/**
 * Guest magic-link invites — Feature 2.2 / Step 20.
 * Auth is token-only (cookie after redeem), fully separate from Clerk.
 */
export const guestInvites = pgTable(
  "guest_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    token: text("token").notNull().unique(),
    role: text("role").notNull(),
    guestOrgName: text("guest_org_name"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    redeemedUserId: uuid("redeemed_user_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("guest_invites_session_id_idx").on(table.sessionId),
    index("guest_invites_token_idx").on(table.token),
  ]
);

/**
 * External collaborator invites — Clerk account, session-only membership.
 * Does NOT move users.org_id. Distinct from guest magic-links and org invites.
 */
export const sessionCollaboratorInvites = pgTable(
  "session_collaborator_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    token: text("token").notNull().unique(),
    email: text("email").notNull(),
    role: text("role").notNull(),
    externalOrgName: text("external_org_name"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    acceptedUserId: uuid("accepted_user_id").references(() => users.id),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("session_collaborator_invites_session_id_idx").on(table.sessionId),
    index("session_collaborator_invites_token_idx").on(table.token),
    index("session_collaborator_invites_email_idx").on(table.email),
  ]
);

/**
 * Invite a Clerk user into a Team organization (employees / teammates).
 * Accept inserts org_memberships (member) and switches active_org_id —
 * never used for freelancers (use collaborator invites). Guests never become org members.
 */
export const orgInvites = pgTable(
  "org_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    token: text("token").notNull().unique(),
    email: text("email").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    acceptedUserId: uuid("accepted_user_id").references(() => users.id),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("org_invites_org_id_idx").on(table.orgId),
    index("org_invites_token_idx").on(table.token),
  ]
);

/**
 * Org-scoped custom session types — structured fields only (not Patterns).
 * Built-ins live in `src/lib/session-templates.ts`.
 */
export const orgSessionTemplates = pgTable(
  "org_session_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    fields: jsonb("fields")
      .$type<
        Array<{
          key: string;
          label: string;
          type: "text" | "list" | "checkbox";
        }>
      >()
      .notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("org_session_templates_org_id_idx").on(table.orgId),
    unique("org_session_templates_org_id_slug_unique").on(
      table.orgId,
      table.slug
    ),
  ]
);

/**
 * Org audit log — rename, invites, role changes, removals, ownership transfer.
 * Distinct from the session event timeline.
 */
export const orgAuditEvents = pgTable(
  "org_audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    action: text("action").notNull(),
    targetUserId: uuid("target_user_id").references(() => users.id),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("org_audit_events_org_id_created_at_idx").on(
      table.orgId,
      table.createdAt
    ),
  ]
);

/**
 * Views and audit-CSV exports by a team Owner/Admin who has no session seat.
 * Not session_events, and not included in the session audit CSV.
 */
export const adminSessionViews = pgTable(
  "admin_session_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    viewerUserId: uuid("viewer_user_id")
      .notNull()
      .references(() => users.id),
    action: text("action").notNull(),
    /** UTC calendar day. Views are unique per session, viewer, and this day. */
    viewedOn: date("viewed_on").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  }
);

/**
 * Per-user read cursor. A missing row means no unread badge.
 * Not session_events, and not included in the session audit CSV.
 * The check and cascade FKs live in drizzle/0020_session_read_markers.sql.
 */
export const sessionReadMarkers = pgTable(
  "session_read_markers",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    lastReadSeq: integer("last_read_seq").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sessionId, table.userId] }),
    index("session_read_markers_user_id_idx").on(table.userId),
  ]
);
