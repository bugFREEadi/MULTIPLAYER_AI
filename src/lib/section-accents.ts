/**
 * Per-page header eyebrows for PageHeader / docs.
 * Visual accent is app-wide pink — no per-page color themes.
 */
export const SECTION_IDS = [
  "sessions",
  "analytics",
  "patterns",
  "agents",
  "memory",
  "tools",
  "budget",
  "policies",
  "session-types",
  "team",
  "compare",
  "settings",
] as const;

export type SectionId = (typeof SECTION_IDS)[number];

export type SectionMeta = {
  id: SectionId;
  eyebrow: string;
  /** Short human label for docs / debugging */
  accentName: string;
};

export const SECTIONS: Record<SectionId, SectionMeta> = {
  sessions: {
    id: "sessions",
    eyebrow: "Workspace",
    accentName: "Pink (primary)",
  },
  analytics: {
    id: "analytics",
    eyebrow: "Intelligence",
    accentName: "Pink (primary)",
  },
  patterns: {
    id: "patterns",
    eyebrow: "Library",
    accentName: "Pink (primary)",
  },
  agents: {
    id: "agents",
    eyebrow: "Fleet",
    accentName: "Pink (primary)",
  },
  memory: {
    id: "memory",
    eyebrow: "Knowledge",
    accentName: "Pink (primary)",
  },
  tools: {
    id: "tools",
    eyebrow: "Integrations",
    accentName: "Pink (primary)",
  },
  budget: {
    id: "budget",
    eyebrow: "Spend",
    accentName: "Pink (primary)",
  },
  policies: {
    id: "policies",
    eyebrow: "Governance",
    accentName: "Pink (primary)",
  },
  "session-types": {
    id: "session-types",
    eyebrow: "Templates",
    accentName: "Pink (primary)",
  },
  team: {
    id: "team",
    eyebrow: "Organization",
    accentName: "Pink (primary)",
  },
  compare: {
    id: "compare",
    eyebrow: "Branches",
    accentName: "Pink (primary)",
  },
  settings: {
    id: "settings",
    eyebrow: "Account",
    accentName: "Pink (primary)",
  },
};
