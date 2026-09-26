/**
 * Single source of truth for session role capabilities.
 * Encodes what the server enforces TODAY (not aspirational matrix rows).
 * See PERMISSIONS_AUDIT_DIFF below and the Part 2 report for intended vs actual.
 */

export const ROLES = [
  "owner",
  "pilot",
  "co_pilot",
  "reviewer",
  "observer",
  "auditor",
] as const;

export type Role = (typeof ROLES)[number];

export type Capability =
  | "session.view"
  | "session.replay"
  | "message.send"
  | "control.take"
  | "control.request"
  | "control.respond"
  | "control.revoke"
  | "control.hand_to"
  | "control.mode"
  | "suggestion.create"
  | "suggestion.resolve"
  | "checkpoint.resolve"
  | "checkpoint.raise_manual"
  | "members.invite"
  | "members.change_role"
  | "members.remove"
  | "session.branch"
  | "session.merge"
  | "session.handoff"
  | "audit.export"
  | "session.archive"
  | "session.delete";

export type CapabilityWhen =
  | "controller"
  | "controller_or_owner"
  | "open_or_empty_seat"
  | "request_mode"
  | "vs_co_pilot_only"
  | "required_role"
  | "controller_not_locked"
  | "any_mode_owner_override";

export type CapabilityRule =
  | true
  | {
      when: CapabilityWhen;
      note: string;
    };

export type RoleMeta = {
  label: string;
  whoFor: string;
  can: string[];
  cannot: string[];
  example: string;
};

/** Matrix row labels for guides (order = display order). */
export const CAPABILITY_ROWS: Array<{
  id: Capability;
  label: string;
  group: "Driving" | "Control" | "Collaboration" | "Governance" | "Admin";
}> = [
  { id: "session.view", label: "View session + live stream", group: "Driving" },
  { id: "session.replay", label: "View event log + replay", group: "Driving" },
  {
    id: "message.send",
    label: "Send messages / drive agent",
    group: "Driving",
  },
  { id: "control.take", label: "Take control", group: "Control" },
  { id: "control.request", label: "Request control", group: "Control" },
  {
    id: "control.respond",
    label: "Approve / deny control requests",
    group: "Control",
  },
  { id: "control.revoke", label: "Revoke control", group: "Control" },
  { id: "control.hand_to", label: "Hand control to someone", group: "Control" },
  { id: "control.mode", label: "Change control mode", group: "Control" },
  {
    id: "suggestion.create",
    label: "Suggest a redirect",
    group: "Collaboration",
  },
  {
    id: "suggestion.resolve",
    label: "Accept / dismiss suggestions",
    group: "Collaboration",
  },
  {
    id: "session.branch",
    label: "Branch session",
    group: "Collaboration",
  },
  { id: "session.merge", label: "Merge branch", group: "Collaboration" },
  { id: "session.handoff", label: "Handoff summary", group: "Collaboration" },
  {
    id: "checkpoint.resolve",
    label: "Resolve checkpoints",
    group: "Governance",
  },
  {
    id: "checkpoint.raise_manual",
    label: "Raise manual checkpoint",
    group: "Governance",
  },
  { id: "members.invite", label: "Invite members", group: "Admin" },
  {
    id: "members.change_role",
    label: "Change roles",
    group: "Admin",
  },
  { id: "members.remove", label: "Remove members", group: "Admin" },
  {
    id: "audit.export",
    label: "Export audit / session record",
    group: "Admin",
  },
  { id: "session.archive", label: "Archive / complete session", group: "Admin" },
  { id: "session.delete", label: "Delete session", group: "Admin" },
];

const ALL_VIEW: Partial<Record<Capability, CapabilityRule>> = {
  "session.view": true,
  "session.replay": true,
};

/**
 * Current server enforcement (Part 1 control + existing RBAC).
 * Conditional rules still require runtime checks (controller, mode, policy).
 */
export const ROLE_CAPABILITIES: Record<
  Role,
  Partial<Record<Capability, CapabilityRule>>
> = {
  owner: {
    ...ALL_VIEW,
    "message.send": {
      when: "controller",
      note: "Only while holding the pen (controller_user_id).",
    },
    "control.take": {
      when: "any_mode_owner_override",
      note: "Owner can take instantly in Open, Request, or Locked (CAS override).",
    },
    "control.respond": true,
    "control.revoke": true,
    "control.hand_to": true,
    "control.mode": true,
    "suggestion.resolve": {
      when: "controller_or_owner",
      note: "Owner may accept while not controlling — auto owner_take first.",
    },
    "checkpoint.resolve": {
      when: "required_role",
      note: "Only if the checkpoint policy's required_role is owner.",
    },
    "checkpoint.raise_manual": true,
    "members.invite": true,
    "members.change_role": true,
    "session.branch": true,
    "session.merge": true,
    "session.handoff": true,
    // Event log is readable by any member; no separate export gate.
    "audit.export": true,
    "session.archive": true,
  },
  pilot: {
    ...ALL_VIEW,
    "message.send": {
      when: "controller",
      note: "Only while holding the pen.",
    },
    "control.take": {
      when: "open_or_empty_seat",
      note: "Open mode instant take, or empty seat (not Locked). Not in Request mode.",
    },
    "control.request": {
      when: "request_mode",
      note: "Request mode only; 30s cooldown after deny.",
    },
    "control.respond": {
      when: "controller",
      note: "Current controller (or Owner) can approve/deny.",
    },
    "control.revoke": {
      when: "vs_co_pilot_only",
      note: "Pilot may revoke only a Co-Pilot controller — never Owner or another Pilot.",
    },
    "control.hand_to": {
      when: "controller_not_locked",
      note: "While controlling; Locked mode is Owner-only for hand-off.",
    },
    "suggestion.resolve": {
      when: "controller",
      note: "Non-controlling Pilot cannot accept (Owner can).",
    },
    "checkpoint.resolve": {
      when: "required_role",
      note: "Only if policy required_role is pilot.",
    },
    "checkpoint.raise_manual": true,
    // CURRENT: Pilot shares members.manage with Owner (invite + change role).
    "members.invite": true,
    "members.change_role": true,
    "session.branch": true,
    "session.merge": true,
    "session.handoff": true,
    "audit.export": true,
    // CURRENT: complete session uses members.manage → Pilot allowed.
    "session.archive": true,
  },
  co_pilot: {
    ...ALL_VIEW,
    "message.send": {
      when: "controller",
      note: "Only while holding the pen.",
    },
    "control.take": {
      when: "open_or_empty_seat",
      note: "Open mode or empty seat; not Locked; Request mode must use request.",
    },
    "control.request": {
      when: "request_mode",
      note: "Request mode only.",
    },
    "control.respond": {
      when: "controller",
      note: "While controller (Owner also always can).",
    },
    "control.hand_to": {
      when: "controller_not_locked",
      note: "While controlling; not in Locked mode.",
    },
    "suggestion.resolve": {
      when: "controller",
      note: "While controller only.",
    },
    "checkpoint.resolve": {
      when: "required_role",
      note: "Only if policy required_role is co_pilot.",
    },
    "checkpoint.raise_manual": true,
    "session.branch": true,
    "session.handoff": true,
    "audit.export": true,
  },
  reviewer: {
    ...ALL_VIEW,
    "suggestion.create": true,
    "checkpoint.resolve": {
      when: "required_role",
      note: "Only if policy required_role is reviewer.",
    },
    "audit.export": true,
  },
  observer: {
    ...ALL_VIEW,
    // CURRENT: checkpoint resolve allows any matching required_role, including observer.
    "checkpoint.resolve": {
      when: "required_role",
      note: "Server allows resolve if policy required_role is observer (intended matrix: No).",
    },
    "audit.export": true,
  },
  auditor: {
    ...ALL_VIEW,
    // CURRENT: same as observer — can resolve if policy names auditor.
    "checkpoint.resolve": {
      when: "required_role",
      note: "Server allows resolve if policy required_role is auditor (intended matrix: No).",
    },
    "audit.export": true,
  },
};

export const ROLE_META: Record<Role, RoleMeta> = {
  owner: {
    label: "Owner",
    whoFor:
      "The person accountable for the session (usually its creator).",
    can: [
      "Take or reclaim control in any mode",
      "Revoke anyone's control; set Open / Request / Locked",
      "Manage members and roles; branch, merge, handoff",
      "Complete the session; drive while controller",
    ],
    cannot: [
      "Resolve a checkpoint whose policy requires a different role",
    ],
    example:
      "Eng lead who starts an incident session, lets a Co-Pilot drive, and takes back control before a production step.",
  },
  pilot: {
    label: "Pilot",
    whoFor: "A trusted driver with elevated control.",
    can: [
      "Drive while controller; take in Open; request in Request mode",
      "Revoke a Co-Pilot's control; branch and merge; handoff",
      "Invite members and change roles (current server)",
    ],
    cannot: [
      "Revoke the Owner or another Pilot",
      "Change control mode",
      "Take control in Locked mode without Owner hand-off",
    ],
    example: "Senior engineer running the debugging while the Owner watches.",
  },
  co_pilot: {
    label: "Co-Pilot",
    whoFor: "A collaborator who can drive when given the seat.",
    can: [
      "Drive while controller; take in Open; request in Request mode",
      "Branch; handoff; hand off control while driving (not Locked)",
    ],
    cannot: [
      "Revoke anyone",
      "Merge branches",
      "Change control mode or take control in Locked mode",
    ],
    example:
      "Teammate who asks for control to try a fix, then releases it.",
  },
  reviewer: {
    label: "Reviewer",
    whoFor: "Advises and approves without driving.",
    can: [
      "Watch live; suggest redirects",
      "Resolve checkpoints when the policy names Reviewer",
    ],
    cannot: [
      "Send messages to the agent",
      "Take or request control",
    ],
    example:
      "Security reviewer who suggests a safer query and approves a checkpoint.",
  },
  observer: {
    label: "Observer",
    whoFor: "Read-only participant.",
    can: ["Watch live, read the event log, replay"],
    cannot: [
      "Suggest, drive, or take control",
      "Intended: never resolve checkpoints (server still allows if policy names Observer)",
    ],
    example: "PM following an incident without adding noise.",
  },
  auditor: {
    label: "Auditor",
    whoFor: "Compliance / after-the-fact review.",
    can: [
      "View and replay the full event log",
      "Read session record (same path as other members today)",
    ],
    cannot: [
      "Suggest, drive, or take control",
      "Intended: never resolve live checkpoints (server still allows if policy names Auditor)",
    ],
    example:
      "Compliance officer replaying who approved a production deploy and why.",
  },
};

/** Whether the role has any path to this capability (ignoring runtime when). */
export function roleHasCapability(role: string, capability: Capability): boolean {
  if (!isRole(role)) return false;
  const rule = ROLE_CAPABILITIES[role][capability];
  return rule === true || (typeof rule === "object" && rule !== null);
}

export function getCapabilityRule(
  role: string,
  capability: Capability
): CapabilityRule | undefined {
  if (!isRole(role)) return undefined;
  return ROLE_CAPABILITIES[role][capability];
}

export function isRole(role: string): role is Role {
  return (ROLES as readonly string[]).includes(role);
}

/** Cell display for matrices. */
export type CapabilityCell =
  | { kind: "yes" }
  | { kind: "no" }
  | { kind: "conditional"; short: string; note: string };

export function capabilityCell(
  role: Role,
  capability: Capability
): CapabilityCell {
  const rule = ROLE_CAPABILITIES[role][capability];
  if (rule === true) return { kind: "yes" };
  if (!rule) return { kind: "no" };
  const shortByWhen: Record<CapabilityWhen, string> = {
    controller: "Controller",
    controller_or_owner: "Controller / Owner",
    open_or_empty_seat: "Mode",
    request_mode: "Mode",
    vs_co_pilot_only: "vs Co-Pilot",
    required_role: "Policy",
    controller_not_locked: "Controller",
    any_mode_owner_override: "Yes",
  };
  return {
    kind: "conditional",
    short: shortByWhen[rule.when],
    note: rule.note,
  };
}

export type ControlMode = "open" | "request" | "locked";

export function controlModeDrawerText(mode: ControlMode): string {
  switch (mode) {
    case "open":
      return "Open mode — eligible drivers can take control instantly; the Owner can always reclaim.";
    case "request":
      return "Request mode — ask the driver for control; the Owner can always take it back.";
    case "locked":
      return "Locked by Owner — only the Owner can take or hand off control.";
  }
}

/**
 * Map legacy SessionAction → Capability for the RBAC choke-point.
 */
export const SESSION_ACTION_CAPABILITY = {
  "user_message.write": "message.send",
  "suggestion.write": "suggestion.create",
  "suggestion.resolve": "suggestion.resolve",
  "members.manage": "members.invite",
  "session.take_control": "control.take",
  "checkpoint.raise_manual": "checkpoint.raise_manual",
  "session.branch": "session.branch",
  "session.merge": "session.merge",
  "session.handoff": "session.handoff",
} as const;

export type SessionActionFromPermissions =
  keyof typeof SESSION_ACTION_CAPABILITY;
