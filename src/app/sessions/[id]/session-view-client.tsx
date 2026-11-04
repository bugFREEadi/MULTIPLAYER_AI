"use client";

import { useCompletion } from "@ai-sdk/react";
import { useAuth } from "@clerk/nextjs";
import {
  Bot,
  Loader2,
  Brain,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  FileText,
  LayoutTemplate,
  MessagesSquare,
  Network,
  Repeat2,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { ShareDialog } from "@/components/share-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useToast } from "@/components/app-toast";
import { RoleBadge } from "@/components/app-shell";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TIMELINE_LEGEND,
  categorizeTimelineEvent,
} from "@/lib/timeline-categories";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  ChatBubble,
  ChatBubbleAvatar,
  ChatBubbleMessage,
} from "@/components/ui/chat-bubble";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { MessageText } from "@/components/message-text";
import { useSessionLiveChannel } from "@/hooks/use-session-live";
import { useSessionControl } from "@/hooks/use-session-control";
import {
  composerDraftKey,
  readComposerDraft,
  writeComposerDraft,
} from "@/lib/composer-draft";
import { composerShortcut } from "@/lib/composer-format";
import type { LiveSessionEventPayload } from "@/lib/realtime-types";
import {
  isSessionTemplateId,
  templateUsesRelatedContext,
  type SessionTemplateId,
} from "@/lib/sessions/session-templates";
import {
  eventsThrough,
  filterVisibleTimelineEvents,
  resolvedCheckpointIds as resolvedCheckpointIdsFromEvents,
} from "@/lib/timeline-replay";
import { CustomTemplatePanels } from "./custom-template-panels";
import { TemplateStructuredPanels } from "./template-panels";
import { RelatedContextPanel } from "./related-context-panel";
import { PatternScaffoldPanel } from "./pattern-scaffold-panel";
import TimelineScrubber from "./timeline-scrubber";
import {
  ControlComposerHint,
  SessionControlBar,
  type ControlMode,
  type ControlState,
} from "./session-control-bar";
import { RolesDrawer } from "@/components/roles/roles-drawer";
import { resolveComposerState } from "@/lib/composer-state";
import { ROLE_META, isRole, type Role } from "@/lib/permissions";
import { formatTeamRole } from "@/lib/team-labels";
import {
  ADD_MEMBER_EMPTY,
  GUEST_HELPER,
  PERSONAL_SESSION_SHARE,
  TEAM_ADMIN_RECORDED_NOTE,
  TEAM_ADMIN_VIEW_NOTE,
} from "@/lib/workspace-help";

/**
 * Attach Clerk session JWT when available. Cookie auth alone has been flaky on
 * some POSTs (handoff/memory) after long-lived live SSE — Authorization is the
 * documented Clerk fallback and does not weaken server-side RBAC.
 */
async function withClerkRequestInit(
  getToken: () => Promise<string | null>,
  init?: RequestInit
): Promise<RequestInit> {
  const token = await getToken();
  const headers = new Headers(init?.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return {
    ...init,
    credentials: "include",
    headers,
  };
}

type SessionEvent = {
  id: string;
  sequenceNumber: number;
  eventType: string;
  actorType: string;
  actorId?: string | null;
  sessionId?: string | null;
  payload: Record<string, unknown>;
  createdAt: string | null;
  costUsd?: string | null;
  tokenUsage?: Record<string, unknown> | null;
};

type SessionDetail = {
  id: string;
  title: string | null;
  status: string;
  orgId?: string | null;
  visibility?: string | null;
  sessionTemplate?: string | null;
  orgSessionTemplateId?: string | null;
  parentSessionId?: string | null;
  forkedFromEventSeq?: number | null;
  generalAccess?: string | null;
  teamAccessRole?: string | null;
};

type SessionAccessInfo = {
  source: string | null;
  role: string | null;
  teamRole: string | null;
  generalAccess: string;
  teamAccessRole: string;
  orgName: string | null;
  orgKind: string | null;
  canManageShare: boolean;
};

type SessionWorkspace = {
  id: string;
  name: string;
  kind: string;
};

type Membership = {
  role: string;
  userId?: string;
  isGuest?: boolean | null;
};

type Permissions = {
  canWriteUserMessage: boolean;
  canPostSuggestion: boolean;
  canResolveSuggestion: boolean;
  canManageMembers: boolean;
  canCompleteSession?: boolean;
  canReopenSession?: boolean;
  canTakeControl: boolean;
  canRaiseManualCheckpoint?: boolean;
  canBranch?: boolean;
  canMerge?: boolean;
  canGenerateHandoff?: boolean;
};

type PendingDecision = {
  id: string;
  sequenceNumber: number;
  policyName: string;
  requiredRole: string | null;
  reason: string | null;
  createdAt: string | null;
};

type BranchSummary = {
  id: string;
  title: string | null;
  forkedFromEventSeq: number | null;
  status: string;
};

type SessionMember = {
  userId: string;
  role: string;
  name: string | null;
  email: string | null;
  isExternal?: boolean | null;
  guestOrgName?: string | null;
  isGuest?: boolean | null;
  orgRole?: string | null;
};

const SESSION_ROLE_OPTIONS = [
  { value: "pilot", label: "Pilot" },
  { value: "co_pilot", label: "Co-Pilot" },
  { value: "reviewer", label: "Reviewer" },
  { value: "observer", label: "Observer" },
  { value: "auditor", label: "Auditor" },
] as const;

function sessionRoleLabel(role: string): string {
  return SESSION_ROLE_OPTIONS.find((o) => o.value === role)?.label ?? role;
}

function roleNoticeStorageKey(sessionId: string) {
  return `mp-role-notice:${sessionId}`;
}

function unreadHoldKey(sessionId: string) {
  return `mp-unread-hold:${sessionId}`;
}

function unreadReloadKey(sessionId: string) {
  return `mp-unread-reload:${sessionId}`;
}

function hasUnreadHold(sessionId: string) {
  try {
    return sessionStorage.getItem(unreadHoldKey(sessionId)) === "1";
  } catch {
    return false;
  }
}

function setUnreadHold(sessionId: string) {
  try {
    sessionStorage.setItem(unreadHoldKey(sessionId), "1");
  } catch {
    /* ignore */
  }
}

function clearUnreadHold(sessionId: string) {
  try {
    sessionStorage.removeItem(unreadHoldKey(sessionId));
  } catch {
    /* ignore */
  }
}

const unreadMountTokens = new Map<string, symbol>();

function latestRoleChangeForUser(
  events: SessionEvent[],
  userId: string
): { eventId: string; role: Role } | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (!event || event.eventType !== "role_change") continue;
    if (event.payload.target_user_id !== userId) continue;
    if (event.actorId && event.actorId === userId) continue;
    const toRole = event.payload.to_role;
    if (typeof toRole !== "string" || !isRole(toRole)) continue;
    return { eventId: event.id, role: toRole };
  }
  return null;
}

function TimelineItem({
  event,
  className,
  children,
  showNew = false,
}: {
  event: SessionEvent;
  className?: string;
  children: ReactNode;
  showNew?: boolean;
}) {
  const cat = categorizeTimelineEvent({
    eventType: event.eventType,
    actorType: event.actorType,
    payload: event.payload,
  });
  return (
    <li
      id={`event-${event.id}`}
      data-timeline-category={cat.id}
      data-timeline-color={cat.color}
      style={{
        borderLeftWidth: 3,
        borderLeftStyle: cat.system ? "dashed" : "solid",
        borderLeftColor: cat.color,
        paddingLeft: 12,
      }}
      className={`${className ?? ""} ${cat.system ? "text-[12px]" : ""}`.trim()}
    >
      {showNew ? (
        <div
          data-testid="unread-divider"
          className="mb-2 flex items-center gap-2 text-[11px] font-medium text-[#5C5A55]"
        >
          <span className="h-px flex-1 bg-[#E6E2D9]" />
          New
          <span className="h-px flex-1 bg-[#E6E2D9]" />
        </div>
      ) : null}
      <span
        data-testid="timeline-category-pill"
        className="mb-1 inline-flex rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium leading-none"
        style={{ backgroundColor: cat.tint, color: cat.color }}
      >
        {cat.label}
      </span>
      {children}
    </li>
  );
}

function memberRoleLabel(member: SessionMember): string {
  if (member.isExternal) {
    return member.guestOrgName?.trim()
      ? `External · ${member.guestOrgName.trim()} · ${member.role}`
      : `External · ${member.role}`;
  }
  if (member.isGuest) {
    return `Guest · ${member.role}`;
  }
  return member.role;
}

function memberDisplayName(member: SessionMember): string {
  return (
    member.name?.trim() ||
    member.email?.trim() ||
    member.userId.slice(0, 8)
  );
}

function memberInitials(member: SessionMember): string {
  const raw = member.name?.trim() || member.email?.trim() || member.userId;
  const parts = raw.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return raw.slice(0, 2).toUpperCase();
}

function MetaPill({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: "warn" | "info" | "muted" | "ok";
}) {
  const cls =
    tone === "warn"
      ? "meta-pill-attention"
      : tone === "ok"
        ? "meta-pill-live"
        : "";
  return <span className={`meta-pill ${cls}`}>{children}</span>;
}

/** Visual-only mock detection — does not change stored event payloads. */
function mockDisplay(content: string): { isMock: boolean; text: string } {
  const isMock =
    content.includes("[MOCK") ||
    /MOCK HANDOFF/i.test(content) ||
    /^MOCK\b/i.test(content.trim());
  const text = content.replace(/^\[MOCK[^\]]*\]\s*/i, "");
  return { isMock, text };
}

type RecalledMemoryFact = {
  id: string;
  fact: string;
  scope: string;
  sourceSessionId: string | null;
  sourceEventSeq: number | null;
  sourceSessionTitle: string | null;
  distance: number;
  score: number;
};

function eventContent(event: SessionEvent): string {
  const payload = event.payload;
  if (payload && typeof payload.content === "string") {
    return payload.content;
  }
  if (event.eventType === "session_completed") return "Session marked completed";
  if (event.eventType === "session_reopened") return "Session reopened";
  if (event.eventType === "handoff_brief") {
    if (typeof payload.summary === "string") return payload.summary;
  }
  if (event.eventType === "agent_tool_call") {
    const tool =
      typeof payload.tool_name === "string" ? payload.tool_name : "tool";
    const result =
      payload.result && typeof payload.result === "object"
        ? (payload.result as Record<string, unknown>)
        : null;
    if (result) {
      const issue =
        result.issue && typeof result.issue === "object"
          ? (result.issue as Record<string, unknown>)
          : null;
      if (result.ok === true && issue && typeof issue.identifier === "string") {
        const url = typeof issue.url === "string" ? issue.url : "";
        const title = typeof issue.title === "string" ? issue.title : "";
        return `Created Linear issue ${issue.identifier}${title ? `: ${title}` : ""}${
          url ? ` (${url})` : ""
        }`;
      }
      if (result.ok === false && typeof result.error === "string") {
        return `The ${tool} request was approved but failed: ${result.error}`;
      }
    }
    return `[tool_call] ${tool}`;
  }
  if (event.eventType === "role_change") {
    if (payload.action === "take_control") {
      const to =
        typeof payload.new_pilot_name === "string" && payload.new_pilot_name.trim()
          ? payload.new_pilot_name.trim()
          : typeof payload.new_pilot_user_id === "string"
            ? payload.new_pilot_user_id.slice(0, 8)
            : "someone";
      return `${to} took control (legacy)`;
    }
    const to =
      typeof payload.new_pilot_name === "string" && payload.new_pilot_name.trim()
        ? payload.new_pilot_name.trim()
        : typeof payload.new_pilot_user_id === "string"
          ? payload.new_pilot_user_id.slice(0, 8)
          : "someone";
    const from =
      typeof payload.previous_pilot_name === "string" &&
      payload.previous_pilot_name.trim()
        ? payload.previous_pilot_name.trim()
        : typeof payload.previous_pilot_user_id === "string"
          ? payload.previous_pilot_user_id.slice(0, 8)
          : null;
    if (from) {
      return `${from} transferred pilot control to ${to}`;
    }
    return `${to} took pilot control`;
  }
  if (event.eventType.startsWith("control_")) {
    const target =
      typeof payload.target_name === "string" && payload.target_name.trim()
        ? payload.target_name.trim()
        : typeof payload.target_user_id === "string"
          ? payload.target_user_id.slice(0, 8)
          : null;
    const via = typeof payload.via === "string" ? payload.via : null;
    switch (event.eventType) {
      case "control_granted":
        return target
          ? `${target} granted control${via ? ` (${via})` : ""}`
          : `Control granted${via ? ` (${via})` : ""}`;
      case "control_requested":
        return "Control requested";
      case "control_denied":
        return target ? `Control denied for ${target}` : "Control denied";
      case "control_expired":
        return target
          ? `Control request expired for ${target}`
          : "Control request expired";
      case "control_released":
        return "Control released";
      case "control_revoked":
        return target ? `Control revoked from ${target}` : "Control revoked";
      case "control_handed":
        return target ? `Control handed to ${target}` : "Control handed off";
      case "control_mode_changed": {
        const fromMode =
          typeof payload.from === "string" ? payload.from : "?";
        const toMode = typeof payload.to === "string" ? payload.to : "?";
        return `Control mode ${fromMode} → ${toMode}`;
      }
      default:
        return event.eventType.replaceAll("_", " ");
    }
  }
  return JSON.stringify(payload);
}

function isUserSide(event: SessionEvent) {
  if (
    event.eventType === "role_change" ||
    event.eventType === "session_completed" ||
    event.eventType === "session_reopened" ||
    event.eventType.startsWith("control_") ||
    event.eventType === "suggestion" ||
    event.eventType === "handoff_brief" ||
    event.eventType === "checkpoint_raised"
  ) {
    return false;
  }
  return event.eventType === "user_message" || event.actorType === "human";
}

function mergeEvents(prev: SessionEvent[], incoming: SessionEvent[]): SessionEvent[] {
  const byId = new Map(prev.map((e) => [e.id, e]));
  for (const event of incoming) {
    byId.set(event.id, event);
  }
  return [...byId.values()].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
}

function livePayloadToEvent(payload: LiveSessionEventPayload): SessionEvent {
  const e = payload.event;
  return {
    id: e.id,
    sequenceNumber: e.sequenceNumber,
    eventType: e.eventType,
    actorType: e.actorType,
    actorId: e.actorId,
    payload: e.payload,
    createdAt: e.createdAt,
    costUsd: e.costUsd ?? null,
    tokenUsage: e.tokenUsage ?? null,
  };
}

function eventsForCostMeter(
  events: SessionEvent[],
  completed: boolean
): SessionEvent[] {
  if (!completed) return events;
  let marker = 0;
  for (const event of events) {
    if (
      event.eventType === "session_completed" &&
      event.sequenceNumber >= marker
    ) {
      marker = event.sequenceNumber;
    }
  }
  if (marker === 0) return events;
  return events.filter((event) => event.sequenceNumber <= marker);
}

function sumEventCosts(events: SessionEvent[]): number {
  let total = 0;
  for (const event of events) {
    if (event.costUsd == null || event.costUsd === "") continue;
    const n = Number(event.costUsd);
    if (Number.isFinite(n)) total += n;
  }
  return total;
}

function formatUsd(amount: number): string {
  if (amount > 0 && amount < 0.01) return amount.toFixed(6);
  return amount.toFixed(4);
}

function resolvedCheckpointIds(events: SessionEvent[]): Set<string> {
  return resolvedCheckpointIdsFromEvents(events);
}

function pendingCheckpointsFromEvents(events: SessionEvent[]): PendingDecision[] {
  const resolved = resolvedCheckpointIds(events);
  return events
    .filter(
      (event) =>
        event.eventType === "checkpoint_raised" && !resolved.has(event.id)
    )
    .map((event) => {
      const payload = event.payload;
      return {
        id: event.id,
        sequenceNumber: event.sequenceNumber,
        policyName:
          typeof payload.policy_name === "string"
            ? payload.policy_name
            : "Checkpoint",
        requiredRole:
          typeof payload.required_role === "string"
            ? payload.required_role
            : null,
        reason: typeof payload.reason === "string" ? payload.reason : null,
        createdAt: event.createdAt,
      };
    });
}

function roleBadgeClass(role: string) {
  switch (role) {
    case "owner":
      return "bg-[var(--role-owner-bg)] text-[var(--role-owner-fg)]";
    case "pilot":
      return "bg-[var(--role-pilot-bg)] text-[var(--role-pilot-fg)]";
    case "co_pilot":
      return "bg-[var(--role-copilot-bg)] text-[var(--role-copilot-fg)]";
    case "reviewer":
      return "bg-[var(--role-reviewer-bg)] text-[var(--role-reviewer-fg)]";
    case "observer":
      return "bg-[var(--role-observer-bg)] text-[var(--role-observer-fg)]";
    case "auditor":
      return "bg-[var(--role-auditor-bg)] text-[var(--role-auditor-fg)]";
    default:
      return "bg-[var(--surface-2)] text-[var(--muted-foreground)] border border-[var(--border)]";
  }
}

/** Light collapse for heavy intelligence panels — section label, not accordion chrome. */
function SoftCollapse({
  label,
  icon: Icon,
  testId,
  open,
  onToggle,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  testId: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <Collapsible
      data-testid={testId}
      open={open}
      onOpenChange={() => onToggle()}
    >
      <CollapsibleTrigger
        type="button"
        data-testid={`${testId}-toggle`}
        data-open={open ? "true" : undefined}
        className="rail-row"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {Icon ? (
            <Icon aria-hidden className="rail-row-icon" strokeWidth={1.75} />
          ) : null}
          <span className="truncate">{label}</span>
        </span>
        <ChevronRight
          aria-hidden
          className="rail-row-chevron"
          strokeWidth={1.75}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 px-2 pt-1.5 pb-3">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

function streamingFetch(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  onRawChunk: (text: string, accumulated: string) => void
): Promise<Response> {
  return fetch(input, init).then((response) => {
    if (!response.body) {
      return response;
    }

    const [forLog, forHook] = response.body.tee();
    const decoder = new TextDecoder();
    let accumulated = "";
    let chunkIndex = 0;

    void (async () => {
      const reader = forLog.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value, { stream: true });
          accumulated += text;
          chunkIndex += 1;
          console.log(
            "[mock-stream client raw]",
            new Date().toISOString(),
            `chunk=${chunkIndex}`,
            `len=${text.length}`,
            `total=${accumulated.length}`,
            JSON.stringify(text)
          );
          onRawChunk(text, accumulated);
        }
      } catch (err) {
        console.error("[mock-stream client raw] read error", err);
      }
    })();

    return new Response(forHook, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  });
}

export default function SessionViewClient({
  sessionId,
  expectedTemplate,
  onLiveAccessRevoked,
}: {
  sessionId: string;
  expectedTemplate?: SessionTemplateId;
  /**
   * Return true to handle the revocation in the caller. The guest page uses
   * this for an expired magic link so it can stay on the page.
   */
  onLiveAccessRevoked?: (payload: {
    reason?: string;
    org_name?: string;
  }) => boolean;
}) {
  const { getToken } = useAuth();
  const leavingWorkspaceRef = useRef(false);
  useEffect(() => {
    const onWs = () => {
      leavingWorkspaceRef.current = true;
    };
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
  }, []);
  const { toast } = useToast();
  const [sessionRoleSavingId, setSessionRoleSavingId] = useState<string | null>(
    null
  );
  const [legendOpen, setLegendOpen] = useState(true);
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [roleNotice, setRoleNotice] = useState<{
    eventId: string;
    role: Role;
  } | null>(null);
  const [accessInfo, setAccessInfo] = useState<SessionAccessInfo | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [requestCount, setRequestCount] = useState(0);
  const [joinRole, setJoinRole] = useState("co_pilot");
  const [adminJoinRole, setAdminJoinRole] = useState("observer");
  const [adminAccessRows, setAdminAccessRows] = useState<
    | { id: string; viewerName: string; action: string; viewedOn: string }[]
    | null
  >(null);
  const [permissions, setPermissions] = useState<Permissions | null>(null);
  const [members, setMembers] = useState<SessionMember[]>([]);
  const [events, setEvents] = useState<SessionEvent[]>([]);
  const [lastReadSeq, setLastReadSeq] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveReady, setLiveReady] = useState(false);
  /** True only after the live route sends `ready`, not when history has loaded. */
  const [streamReady, setStreamReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [pendingUser, setPendingUser] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [takingControl, setTakingControl] = useState(false);
  const {
    control,
    loadControl,
    applyControlResponse: applyControlState,
    onControlLiveEvent,
  } = useSessionControl(sessionId);
  const [resolvingCheckpointId, setResolvingCheckpointId] = useState<
    string | null
  >(null);
  const [childBranches, setChildBranches] = useState<BranchSummary[]>([]);
  const [branchingSeq, setBranchingSeq] = useState<number | null>(null);
  const [pendingDecisions, setPendingDecisions] = useState<PendingDecision[]>(
    []
  );
  const [generatingHandoff, setGeneratingHandoff] = useState(false);
  const [memoryFacts, setMemoryFacts] = useState<RecalledMemoryFact[]>([]);
  const [extractingMemory, setExtractingMemory] = useState(false);
  const [taskGraph, setTaskGraph] = useState<{
    id: string;
    goal: string;
    status: string;
  } | null>(null);
  const [taskNodes, setTaskNodes] = useState<
    Array<{
      id: string;
      title: string;
      status: string;
      dependsOn: string[] | null;
      childSessionId: string | null;
      assignedToType: string;
    }>
  >([]);
  const [delegateGoal, setDelegateGoal] = useState("");
  const [delegating, setDelegating] = useState(false);
  const [completingNodeId, setCompletingNodeId] = useState<string | null>(null);
  const [guestInviteUrl, setGuestInviteUrl] = useState<string | null>(null);
  const [guestRole, setGuestRole] = useState<"observer" | "reviewer">(
    "observer"
  );
  const [invitingGuest, setInvitingGuest] = useState(false);
  const [guestOrgName, setGuestOrgName] = useState("");
  const [collaboratorEmail, setCollaboratorEmail] = useState("");
  const [collaboratorRole, setCollaboratorRole] = useState<
    "pilot" | "co_pilot" | "reviewer" | "observer"
  >("reviewer");
  const [collaboratorOrgName, setCollaboratorOrgName] = useState("");
  const [collaboratorInviteUrl, setCollaboratorInviteUrl] = useState<
    string | null
  >(null);
  const [invitingCollaborator, setInvitingCollaborator] = useState(false);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<
    "owner" | "pilot" | "co_pilot" | "reviewer" | "observer" | "auditor"
  >("reviewer");
  const [addingMember, setAddingMember] = useState(false);
  const [addMemberNotice, setAddMemberNotice] = useState<string | null>(null);
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(
    null
  );
  const [removingUserId, setRemovingUserId] = useState<string | null>(null);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [openGuestInvites, setOpenGuestInvites] = useState<
    { id: string; role: string }[]
  >([]);
  const [openCollaboratorInvites, setOpenCollaboratorInvites] = useState<
    { id: string; email: string }[]
  >([]);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [completingSession, setCompletingSession] = useState(false);
  const [completeConfirmOpen, setCompleteConfirmOpen] = useState(false);
  const [reopeningSession, setReopeningSession] = useState(false);
  const [extractingPlaybook, setExtractingPlaybook] = useState(false);
  const [reuseNotice, setReuseNotice] = useState<string | null>(null);
  const memoryExtractLock = useRef(false);
  const playbookExtractLock = useRef(false);
  const [extractedPatternId, setExtractedPatternId] = useState<string | null>(
    null
  );
  /** Intelligence rail — light collapse for heavy panels. */
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>({});
  function togglePanel(id: string) {
    setOpenPanels((prev) => ({ ...prev, [id]: !prev[id] }));
  }
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [rolesDrawerOpen, setRolesDrawerOpen] = useState(false);
  const [showFirstSessionHint, setShowFirstSessionHint] = useState(false);
  const [dismissingHint, setDismissingHint] = useState(false);
  const [inviteTab, setInviteTab] = useState<"team" | "guest" | "external">(
    "team"
  );
  const [workspace, setWorkspace] = useState<SessionWorkspace | null>(null);
  const [budgetBlocked, setBudgetBlocked] = useState(false);
  const [memberQuery, setMemberQuery] = useState("");
  const [orgMemberHits, setOrgMemberHits] = useState<
    { userId: string; name: string | null; email: string | null }[]
  >([]);
  const canManageMembers = Boolean(permissions?.canManageMembers);
  const canCompleteSession = Boolean(permissions?.canCompleteSession);
  const canReopenSession = Boolean(permissions?.canReopenSession);
  /** null = live view; otherwise reconstruct state for events with seq ≤ N */
  const [replayThroughSeq, setReplayThroughSeq] = useState<number | null>(null);
  const streamTextRef = useRef("");
  const eventsRef = useRef<SessionEvent[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const completionLogRef = useRef("");
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingSelectionRef = useRef<[number, number] | null>(null);
  const draftKey =
    membership?.userId && !membership.isGuest
      ? composerDraftKey(membership.userId, sessionId)
      : null;
  const draftKeyRef = useRef<string | null>(null);
  draftKeyRef.current = draftKey;
  /** Skip the persist that would otherwise wipe storage before hydration. */
  const skipDraftPersistRef = useRef(true);
  const sendInFlightRef = useRef(false);
  const sendAcceptedRef = useRef(false);
  const pendingDraftRef = useRef<string | null>(null);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  // Grow with the draft up to the CSS max height, then scroll. Keyed on the
  // draft so streaming tokens do not force a layout read on every render, and
  // so a formatting shortcut restores its selection right after the rewrite.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    const selection = pendingSelectionRef.current;
    if (selection) {
      pendingSelectionRef.current = null;
      el.setSelectionRange(selection[0], selection[1]);
    }
  }, [draft]);

  // A completed session keeps the stored draft out of the composer. The text
  // stays in storage and comes back when the session is reopened.
  const sessionLoaded = session !== null;
  const draftHeld = session?.status === "completed";

  useEffect(() => {
    if (!draftKey || !sessionLoaded) return;
    skipDraftPersistRef.current = true;
    setDraft(draftHeld ? "" : readComposerDraft(draftKey));
  }, [draftKey, sessionLoaded, draftHeld]);

  useEffect(() => {
    if (!draftKey) return;
    if (skipDraftPersistRef.current) {
      skipDraftPersistRef.current = false;
      return;
    }
    if (sendInFlightRef.current || draftHeld) return;
    writeComposerDraft(draftKey, draft);
  }, [draft, draftKey, draftHeld]);

  useEffect(() => {
    const userId = membership?.userId;
    if (!userId) return;
    const latest = latestRoleChangeForUser(events, userId);
    if (!latest) {
      setRoleNotice(null);
      return;
    }
    let dismissed = "";
    try {
      dismissed = sessionStorage.getItem(roleNoticeStorageKey(sessionId)) ?? "";
    } catch {
      dismissed = "";
    }
    setRoleNotice(dismissed === latest.eventId ? null : latest);
  }, [events, membership?.userId, sessionId]);

  function dismissRoleNotice() {
    if (!roleNotice) return;
    try {
      sessionStorage.setItem(roleNoticeStorageKey(sessionId), roleNotice.eventId);
    } catch {
      /* ignore */
    }
    setRoleNotice(null);
  }

  const canWrite = Boolean(permissions?.canWriteUserMessage);
  const canSuggest = Boolean(permissions?.canPostSuggestion);
  const isController = Boolean(
    control?.controller?.userId &&
      membership?.userId &&
      control.controller.userId === membership.userId
  );
  /** Only the controller sends messages; reviewers keep Suggest. */
  const inputMode: "message" | "suggest" | "none" = isController
    ? "message"
    : canSuggest
      ? "suggest"
      : "none";
  const canResolve =
    Boolean(permissions?.canResolveSuggestion) &&
    (isController || membership?.role === "owner");
  const canTakeControl =
    Boolean(permissions?.canTakeControl) && !membership?.isGuest;
  const canBranch = Boolean(permissions?.canBranch);
  const canMerge = Boolean(permissions?.canMerge);
  const canGenerateHandoff = Boolean(permissions?.canGenerateHandoff);
  const sessionPaused = session?.status === "paused_checkpoint";
  const sessionCompleted = session?.status === "completed";
  const isReplaying = replayThroughSeq != null;
  const personalWorkspace = workspace?.kind === "personal" || !session?.orgId;
  const selfMember = members.find((m) => m.userId === membership?.userId);

  const refreshMembership = useCallback(async () => {
    if (leavingWorkspaceRef.current) return;
    let detailRes = await fetch(`/api/sessions/${sessionId}`, {
      cache: "no-store",
    });
    if (detailRes.status === 401) {
      // Right after a full navigation the browser can still carry a session
      // cookie that Clerk is about to refresh. One short retry covers that
      // window instead of leaving the page on "Unauthorized".
      await new Promise((resolve) => setTimeout(resolve, 800));
      detailRes = await fetch(`/api/sessions/${sessionId}`, {
        cache: "no-store",
      });
    }
    const detailData = (await detailRes.json().catch(() => null)) as {
      session?: SessionDetail;
      membership?: Membership;
      permissions?: Permissions;
      members?: SessionMember[];
      showFirstSessionHint?: boolean;
      readMarker?: { lastReadSeq: number | null } | null;
      access?: SessionAccessInfo;
      workspace?: SessionWorkspace | null;
      error?: string;
    } | null;
    if (detailRes.status === 403) {
      try {
        sessionStorage.setItem(
          "mp_toast",
          JSON.stringify({
            message: "You no longer have access to that session",
            t: Date.now(),
          })
        );
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new Event("workspace-changed"));
      window.location.assign("/sessions");
      return;
    }
    if (!detailRes.ok || !detailData?.session) {
      throw new Error(
        detailData?.error ?? `Failed to load session (${detailRes.status})`
      );
    }
    setSession(detailData.session);
    setMembership(detailData.membership ?? null);
    setPermissions(detailData.permissions ?? null);
    setMembers(detailData.members ?? []);
    setAccessInfo(detailData.access ?? null);
    setWorkspace(detailData.workspace ?? null);
    setShowFirstSessionHint(Boolean(detailData.showFirstSessionHint));
    if (
      detailData.access?.source === "member" &&
      hasUnreadHold(sessionId)
    ) {
      setLastReadSeq(detailData.readMarker?.lastReadSeq ?? null);
    }

    const branchesRes = await fetch(`/api/sessions/${sessionId}/branches`);
    if (branchesRes.ok) {
      const branchesData = (await branchesRes.json()) as {
        branches?: BranchSummary[];
      };
      setChildBranches(branchesData.branches ?? []);
    }
  }, [sessionId]);

  useEffect(() => {
    if (accessInfo?.source !== "member") return;
    if (hasUnreadHold(sessionId)) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/sessions/${sessionId}/read-marker`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "read" }),
      });
      if (!res.ok || cancelled || hasUnreadHold(sessionId)) return;
      const data = (await res.json().catch(() => null)) as {
        lastReadSeq?: number;
      } | null;
      if (cancelled || hasUnreadHold(sessionId)) return;
      if (typeof data?.lastReadSeq === "number") {
        setLastReadSeq(data.lastReadSeq);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accessInfo?.source, sessionId]);

  useEffect(() => {
    const token = Symbol();
    unreadMountTokens.set(sessionId, token);
    const reloadKey = unreadReloadKey(sessionId);
    try {
      sessionStorage.removeItem(reloadKey);
    } catch {
      /* ignore */
    }
    const onBeforeUnload = () => {
      try {
        sessionStorage.setItem(reloadKey, "1");
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      queueMicrotask(() => {
        if (unreadMountTokens.get(sessionId) !== token) return;
        try {
          if (sessionStorage.getItem(reloadKey) === "1") {
            sessionStorage.removeItem(reloadKey);
            return;
          }
          sessionStorage.removeItem(unreadHoldKey(sessionId));
        } catch {
          /* ignore */
        }
      });
    };
  }, [sessionId]);

  const loadEvents = useCallback(
    async (since = 0) => {
      const url =
        since > 0
          ? `/api/sessions/${sessionId}/events?since=${since}`
          : `/api/sessions/${sessionId}/events`;
      const res = await fetch(url);
      const data = (await res.json().catch(() => null)) as {
        events?: SessionEvent[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Failed to load events (${res.status})`);
      }
      const incoming = data?.events ?? [];
      if (since > 0) {
        setEvents((prev) => mergeEvents(prev, incoming));
      } else {
        setEvents(incoming);
      }
      return incoming;
    },
    [sessionId]
  );

  const loadPendingDecisions = useCallback(async () => {
    const res = await fetch(`/api/sessions/${sessionId}/pending-decisions`);
    const data = (await res.json().catch(() => null)) as {
      pendingCheckpoints?: PendingDecision[];
      error?: string;
    } | null;
    if (!res.ok) {
      // Soft-fail: a read error must not block Live / event bootstrap (guest path).
      console.warn(
        "[session] pending-decisions",
        data?.error ?? res.status
      );
      setPendingDecisions([]);
      return;
    }
    setPendingDecisions(data?.pendingCheckpoints ?? []);
  }, [sessionId]);

  const ingestLiveEvent = useCallback(
    async (payload: LiveSessionEventPayload) => {
      if (payload.session_id !== sessionId) return;
      const event = livePayloadToEvent(payload);
      const lastSeq = eventsRef.current.reduce(
        (max, e) => Math.max(max, e.sequenceNumber),
        0
      );

      if (event.sequenceNumber > lastSeq + 1) {
        try {
          await loadEvents(lastSeq);
        } catch (err) {
          console.error("[live] gap fill failed", err);
        }
      }

      setEvents((prev) => mergeEvents(prev, [event]));

      if (event.eventType === "user_message") {
        const content =
          typeof event.payload.content === "string" ? event.payload.content : null;
        setPendingUser((pending) =>
          pending && content && pending === content ? null : pending
        );
      }

      if (event.eventType === "role_change") {
        const targetId = event.payload.target_user_id;
        const toRole = event.payload.to_role;
        if (typeof targetId === "string" && typeof toRole === "string") {
          setMembers((prev) =>
            prev.map((m) => (m.userId === targetId ? { ...m, role: toRole } : m))
          );
          if (targetId === membership?.userId) {
            setMembership((prev) => (prev ? { ...prev, role: toRole } : prev));
          }
        }
        try {
          await refreshMembership();
        } catch (err) {
          console.error("[live] membership refresh failed", err);
        }
      }

      if (
        event.eventType === "session_access_changed" ||
        event.eventType === "access_request_resolved" ||
        event.eventType === "member_added"
      ) {
        try {
          await refreshMembership();
        } catch (err) {
          console.error("[live] access refresh failed", err);
        }
      }

      if (event.eventType === "access_requested") {
        const who =
          typeof event.payload.user_id === "string" ? "Someone" : "Someone";
        const requested =
          typeof event.payload.requested_role === "string"
            ? event.payload.requested_role.replaceAll("_", "-")
            : "access";
        toast(`${who} requests ${requested}`);
        setRequestCount((n) => n + 1);
        setShareOpen(true);
      }

      if (event.eventType.startsWith("control_")) {
        await onControlLiveEvent(payload);
      }

      if (
        event.eventType === "checkpoint_raised" ||
        event.eventType === "checkpoint_resolved" ||
        event.eventType === "session_completed" ||
        event.eventType === "session_reopened"
      ) {
        try {
          await refreshMembership();
          await loadPendingDecisions();
        } catch (err) {
          console.error("[live] checkpoint status refresh failed", err);
        }
      }
    },
    [
      loadEvents,
      loadPendingDecisions,
      onControlLiveEvent,
      refreshMembership,
      sessionId,
      toast,
    ]
  );

  useSessionLiveChannel(
    sessionId,
    liveReady,
    (payload) => {
      void ingestLiveEvent(payload);
    },
    {
      onReady: () => {
        setStreamReady(true);
        void loadControl();
        // Redis pub/sub keeps no backlog, so anything published before this
        // subscription landed was never delivered. `ready` arrives after the
        // server subscribed, so re-reading access here cannot miss an event:
        // earlier changes are in this response, later ones come down the
        // stream. Without it a missed approval strands the join banner until
        // a full reload.
        void refreshMembership().catch((err) => {
          console.error("[live] access resync failed", err);
        });
      },
      onDisconnect: () => setStreamReady(false),
      onAccessRevoked: (payload) => {
        if (draftKeyRef.current) writeComposerDraft(draftKeyRef.current, "");
        if (onLiveAccessRevoked?.(payload)) return;
        const orgLabel =
          typeof payload?.org_name === "string" && payload.org_name.trim()
            ? payload.org_name.trim()
            : "the team";
        const message = `You were removed from ${orgLabel}`;
        try {
          sessionStorage.setItem(
            "mp_toast",
            JSON.stringify({ message, t: Date.now() })
          );
        } catch {
          /* ignore */
        }
        window.dispatchEvent(new Event("workspace-changed"));
        window.location.assign(
          `/sessions?removed=${encodeURIComponent(orgLabel)}`
        );
      },
    }
  );

  const {
    completion,
    complete,
    isLoading: isStreaming,
    setCompletion,
    error: completionError,
  } = useCompletion({
    api: `/api/sessions/${sessionId}/stream`,
    streamProtocol: "text",
    fetch: async (input, init) => {
      const res = await streamingFetch(
        input,
        await withClerkRequestInit(getToken, init),
        (_piece, accumulated) => {
          flushSync(() => {
            streamTextRef.current = accumulated;
            setStreamText(accumulated);
          });
        }
      );
      // Clear the stored draft once the message is accepted. A checkpoint
      // pause is 409 after the user_message row exists. Other failures keep it.
      let accepted = res.ok;
      if (!accepted && res.status === 409) {
        const data = (await res.clone().json().catch(() => null)) as {
          paused?: boolean;
        } | null;
        accepted = Boolean(data?.paused);
      }
      if (accepted) {
        sendAcceptedRef.current = true;
        const key = draftKeyRef.current;
        if (key) writeComposerDraft(key, "");
      }
      return res;
    },
    onFinish: async () => {
      sendInFlightRef.current = false;
      pendingDraftRef.current = null;
      sendAcceptedRef.current = false;
      try {
        const lastSeq = eventsRef.current.reduce(
          (max, e) => Math.max(max, e.sequenceNumber),
          0
        );
        await loadEvents(lastSeq);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to refresh events");
      } finally {
        setPendingUser(null);
        setCompletion("");
        setStreamText("");
        streamTextRef.current = "";
        completionLogRef.current = "";
        setResolvingId(null);
      }
    },
    onError: async (err) => {
      const pending = pendingDraftRef.current;
      const accepted = sendAcceptedRef.current;
      pendingDraftRef.current = null;
      sendInFlightRef.current = false;
      sendAcceptedRef.current = false;
      if (pending && !accepted) setDraft(pending);
      setPendingUser(null);
      setStreamText("");
      streamTextRef.current = "";
      setCompletion("");
      try {
        await loadEvents(0);
        await refreshMembership();
      } catch {
        /* ignore */
      }
      if (/budget/i.test(err.message)) setBudgetBlocked(true);
      setError(err.message);
    },
  });

  const composerBlock = sessionCompleted
    ? null
    : resolveComposerState({
        isReplaying,
        isStreaming,
        paused: sessionPaused,
        canWrite,
        canSuggest,
        isController,
        role: membership?.role,
        controlMode: control?.mode,
        driverName: control?.controller
          ? control.controller.name?.trim() ||
            control.controller.email?.trim() ||
            "Someone"
          : null,
        requiredRole: pendingDecisions[0]?.requiredRole ?? null,
        budgetBlocked,
        canManageBudget:
          selfMember?.orgRole === "owner" || selfMember?.orgRole === "admin",
      });
  const inputEnabled =
    inputMode !== "none" &&
    !sessionPaused &&
    !sessionCompleted &&
    !isReplaying &&
    !composerBlock;

  useEffect(() => {
    if (
      !inviteModalOpen ||
      inviteTab !== "team" ||
      personalWorkspace ||
      !workspace?.id
    ) {
      return;
    }
    const handle = window.setTimeout(() => {
      void (async () => {
        const res = await fetch(
          `/api/orgs/${workspace.id}/members?q=${encodeURIComponent(memberQuery)}`
        );
        const data = (await res.json().catch(() => null)) as {
          members?: { userId: string; name: string | null; email: string | null }[];
        } | null;
        setOrgMemberHits(
          (data?.members ?? []).filter((m) => m.userId !== membership?.userId)
        );
      })();
    }, 200);
    return () => window.clearTimeout(handle);
  }, [
    inviteModalOpen,
    inviteTab,
    personalWorkspace,
    workspace?.id,
    memberQuery,
    membership?.userId,
  ]);

  useEffect(() => {
    if (completion === completionLogRef.current) return;
    completionLogRef.current = completion;
  }, [completion]);

  const loadAll = useCallback(async () => {
    setError(null);
    setLoading(true);
    setLiveReady(false);
    setStreamReady(false);
    try {
      await refreshMembership();
      await loadEvents(0);
      await loadPendingDecisions();
      await loadControl();
      setLiveReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load session");
    } finally {
      setLoading(false);
    }
  }, [loadControl, loadEvents, loadPendingDecisions, refreshMembership]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    void fetch(`/api/sessions/${sessionId}/admin-access`, { cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          setAdminAccessRows(null);
          return;
        }
        const data = (await res.json()) as {
          rows?: { id: string; viewerName: string; action: string; viewedOn: string }[];
        };
        setAdminAccessRows(data.rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setAdminAccessRows(null);
      });
    return () => {
      cancelled = true;
    };
  }, [loading, sessionId]);

  useEffect(() => {
    if (!accessInfo?.canManageShare) return;
    let cancelled = false;
    void (async () => {
      const [guests, collaborators] = await Promise.all([
        fetch(`/api/sessions/${sessionId}/guest-invites`, { cache: "no-store" }),
        fetch(`/api/sessions/${sessionId}/collaborator-invites`, {
          cache: "no-store",
        }),
      ]);
      if (cancelled) return;
      if (guests.ok) {
        const data = (await guests.json()) as {
          invites?: { id: string; role: string; redeemed?: boolean }[];
        };
        setOpenGuestInvites(
          (data.invites ?? [])
            .filter((row) => !row.redeemed)
            .map((row) => ({ id: row.id, role: row.role }))
        );
      }
      if (collaborators.ok) {
        const data = (await collaborators.json()) as {
          invites?: { id: string; email: string; accepted?: boolean }[];
        };
        setOpenCollaboratorInvites(
          (data.invites ?? [])
            .filter((row) => !row.accepted)
            .map((row) => ({ id: row.id, email: row.email }))
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accessInfo?.canManageShare, sessionId, members]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible" || leavingWorkspaceRef.current) {
        return;
      }
      void fetch(`/api/sessions/${sessionId}/members`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { members?: SessionMember[] } | null) => {
          if (data?.members) setMembers(data.members);
        })
        .catch(() => {});
    }, 4000);
    return () => window.clearInterval(id);
  }, [sessionId]);

  // If access dies mid-view (remove/leave), bounce to the sessions list
  useEffect(() => {
    if (leavingWorkspaceRef.current) return;
    if (!error) return;
    if (!/not a member|no longer have access|Forbidden/i.test(error)) return;
    try {
      sessionStorage.setItem(
        "mp_toast",
        JSON.stringify({
          message: "You no longer have access to that session",
          t: Date.now(),
        })
      );
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event("workspace-changed"));
    window.location.assign("/sessions");
  }, [error]);

  // A deep link such as /sessions/:id#event-<id> (Activity, search) lands on
  // that event once, then normal follow-the-bottom behaviour resumes.
  const anchorHandledRef = useRef(false);
  useEffect(() => {
    if (anchorHandledRef.current) return;
    const hash = window.location.hash;
    if (!hash.startsWith("#event-")) {
      anchorHandledRef.current = true;
      return;
    }
    if (events.length === 0) return;
    anchorHandledRef.current = true;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    target.setAttribute("data-anchored", "true");
  }, [events]);

  useEffect(() => {
    if (!anchorHandledRef.current) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [events, streamText, pendingUser]);

  useEffect(() => {
    if (completionError) {
      const message = completionError.message;
      if (/budget/i.test(message)) setBudgetBlocked(true);
      setError(message);
      setPendingUser(null);
      setResolvingId(null);
      // Stream may return 409 JSON when a keyword checkpoint pauses the turn.
      void loadEvents(0);
      void refreshMembership();
    }
  }, [completionError, loadEvents, refreshMembership]);

  const liveMaxSeq = useMemo(
    () => events.reduce((max, e) => Math.max(max, e.sequenceNumber), 0),
    [events]
  );

  const displayEvents = useMemo(
    () => eventsThrough(events, replayThroughSeq),
    [events, replayThroughSeq]
  );

  const sessionCostUsd = useMemo(() => {
    const capped = eventsForCostMeter(events, sessionCompleted);
    const shown =
      replayThroughSeq == null
        ? capped
        : capped.filter((event) => event.sequenceNumber <= replayThroughSeq);
    return sumEventCosts(shown);
  }, [events, replayThroughSeq, sessionCompleted]);

  const visibleEvents = useMemo(
    () => filterVisibleTimelineEvents(displayEvents),
    [displayEvents]
  );
  const unreadDividerSeq = useMemo(() => {
    if (lastReadSeq == null) return null;
    return (
      visibleEvents.find((event) => event.sequenceNumber > lastReadSeq)
        ?.sequenceNumber ?? null
    );
  }, [lastReadSeq, visibleEvents]);

  const replayPendingDecisions = useMemo(
    () => pendingCheckpointsFromEvents(displayEvents),
    [displayEvents]
  );

  const shownPendingDecisions = isReplaying
    ? replayPendingDecisions
    : pendingDecisions;

  const activeTemplate: SessionTemplateId | null =
    expectedTemplate ??
    (session?.sessionTemplate && isSessionTemplateId(session.sessionTemplate)
      ? session.sessionTemplate
      : null);
  const hasOrgCustomTemplate = Boolean(session?.orgSessionTemplateId);
  const showRelatedContext =
    templateUsesRelatedContext(activeTemplate) ||
    displayEvents.some((e) => e.eventType === "related_context");
  const showTemplatePanel =
    Boolean(activeTemplate) || hasOrgCustomTemplate || showRelatedContext;

  useEffect(() => {
    if (replayThroughSeq != null && replayThroughSeq >= liveMaxSeq) {
      setReplayThroughSeq(null);
    }
  }, [liveMaxSeq, replayThroughSeq]);

  /**
   * Enter sends, Shift+Enter breaks the line, and the Slack formatting
   * shortcuts rewrite the draft in place. IME composition keeps Enter so
   * confirming a candidate never sends the message.
   */
  function onComposerKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
      return;
    }
    const format = composerShortcut(e);
    if (!format) return;
    e.preventDefault();
    const next = format({
      value: draft,
      start: e.currentTarget.selectionStart,
      end: e.currentTarget.selectionEnd,
    });
    pendingSelectionRef.current = [next.start, next.end];
    setDraft(next.value);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content || isStreaming || !inputEnabled) return;

    setError(null);
    pendingDraftRef.current = draft;
    sendInFlightRef.current = true;
    sendAcceptedRef.current = false;
    setDraft("");

    if (inputMode === "suggest") {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/suggestions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ content }),
        });
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!res.ok) {
          throw new Error(data?.error ?? `Suggest failed (${res.status})`);
        }
        const key = draftKeyRef.current;
        if (key) writeComposerDraft(key, "");
        pendingDraftRef.current = null;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to post suggestion");
        setDraft(draft);
      } finally {
        sendInFlightRef.current = false;
      }
      return;
    }

    if (inputMode !== "message") {
      sendInFlightRef.current = false;
      pendingDraftRef.current = null;
      setDraft(draft);
      setError("Your role cannot post messages in this session");
      return;
    }

    setPendingUser(content);
    setCompletion("");
    setStreamText("");
    streamTextRef.current = "";
    completionLogRef.current = "";
    void complete(content);
  }

  async function onAcceptSuggestion(event: SessionEvent) {
    if (!canResolve || isStreaming) return;
    const content = eventContent(event);
    setError(null);
    setResolvingId(event.id);
    setPendingUser(content);
    setCompletion("");
    setStreamText("");
    streamTextRef.current = "";

    try {
      const res = await streamingFetch(
        `/api/sessions/${sessionId}/suggestions/${event.id}/accept`,
        { method: "POST" },
        (_piece, accumulated) => {
          flushSync(() => {
            streamTextRef.current = accumulated;
            setStreamText(accumulated);
          });
        }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(data?.error ?? `Accept failed (${res.status})`);
      }
      await res.text();
      const lastSeq = eventsRef.current.reduce(
        (max, e) => Math.max(max, e.sequenceNumber),
        0
      );
      await loadEvents(lastSeq);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to accept suggestion");
    } finally {
      setPendingUser(null);
      setStreamText("");
      streamTextRef.current = "";
      setResolvingId(null);
    }
  }

  async function onDismissSuggestion(event: SessionEvent) {
    if (!canResolve || isStreaming) return;
    setResolvingId(event.id);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/suggestions/${event.id}/dismiss`,
        { method: "POST" }
      );
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Dismiss failed (${res.status})`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dismiss suggestion");
    } finally {
      setResolvingId(null);
    }
  }

  async function applyControlResponse(data: {
    members?: SessionMember[];
    control?: ControlState;
    error?: string;
  } | null) {
    if (data?.members) setMembers(data.members);
    if (data?.control) applyControlState(data.control);
    else await loadControl();
    await refreshMembership();
  }

  async function onTakeControl() {
    if (!canTakeControl || takingControl) return;
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control/take`,
        await withClerkRequestInit(getToken, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedControllerUserId: control?.controller?.userId ?? null,
          }),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        members?: SessionMember[];
        control?: ControlState;
        error?: string;
      } | null;
      if (!res.ok) {
        if (res.status === 409) await loadControl();
        throw new Error(data?.error ?? `Take control failed (${res.status})`);
      }
      await applyControlResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to take control");
    } finally {
      setTakingControl(false);
    }
  }

  async function onRequestControl() {
    if (!canTakeControl || takingControl) return;
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control/request`,
        await withClerkRequestInit(getToken, { method: "POST" })
      );
      const data = (await res.json().catch(() => null)) as {
        control?: ControlState;
        error?: string;
        details?: { myCooldownUntil?: string };
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Request failed (${res.status})`);
      }
      await applyControlResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to request control");
      await loadControl();
    } finally {
      setTakingControl(false);
    }
  }

  async function onCancelControl(requestId: string) {
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control/cancel`,
        await withClerkRequestInit(getToken, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ requestId }),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        control?: ControlState;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Cancel failed (${res.status})`);
      }
      await applyControlResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel request");
    } finally {
      setTakingControl(false);
    }
  }

  async function onReleaseControl() {
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control/release`,
        await withClerkRequestInit(getToken, { method: "POST" })
      );
      const data = (await res.json().catch(() => null)) as {
        members?: SessionMember[];
        control?: ControlState;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Release failed (${res.status})`);
      }
      await applyControlResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to release control");
    } finally {
      setTakingControl(false);
    }
  }

  async function onRevokeControl() {
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control/revoke`,
        await withClerkRequestInit(getToken, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedControllerUserId: control?.controller?.userId ?? null,
          }),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        members?: SessionMember[];
        control?: ControlState;
        error?: string;
      } | null;
      if (!res.ok) {
        if (res.status === 409) await loadControl();
        throw new Error(data?.error ?? `Revoke failed (${res.status})`);
      }
      await applyControlResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke control");
    } finally {
      setTakingControl(false);
    }
  }

  async function onRespondControl(
    requestId: string,
    decision: "approve" | "deny"
  ) {
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control/respond`,
        await withClerkRequestInit(getToken, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ requestId, decision }),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        control?: ControlState;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Respond failed (${res.status})`);
      }
      await applyControlResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to respond");
    } finally {
      setTakingControl(false);
    }
  }

  async function onHandControlTo(memberId: string) {
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control/hand-to`,
        await withClerkRequestInit(getToken, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            memberId,
            expectedControllerUserId: control?.controller?.userId ?? null,
          }),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        members?: SessionMember[];
        control?: ControlState;
        error?: string;
      } | null;
      if (!res.ok) {
        if (res.status === 409) await loadControl();
        throw new Error(data?.error ?? `Hand-off failed (${res.status})`);
      }
      await applyControlResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to hand off");
    } finally {
      setTakingControl(false);
    }
  }

  async function onControlModeChange(mode: ControlMode) {
    setTakingControl(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/control-mode`,
        await withClerkRequestInit(getToken, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode }),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        mode?: ControlMode;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Mode change failed (${res.status})`);
      }
      await loadControl();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change mode");
    } finally {
      setTakingControl(false);
    }
  }

  async function onBranchFromEvent(event: SessionEvent) {
    if (!canBranch || branchingSeq != null) return;
    setBranchingSeq(event.sequenceNumber);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/branch`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fromSequenceNumber: event.sequenceNumber }),
      });
      const data = (await res.json().catch(() => null)) as {
        session?: { id: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.session) {
        throw new Error(data?.error ?? `Branch failed (${res.status})`);
      }
      await refreshMembership();
      window.location.href = `/sessions/${data.session.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create branch");
      setBranchingSeq(null);
    }
  }

  async function onResolveCheckpoint(
    event: SessionEvent,
    decision: "approve" | "reject"
  ) {
    setResolvingCheckpointId(event.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/checkpoints/${event.id}/resolve`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ decision }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Resolve failed (${res.status})`);
      }
      await loadEvents(0);
      await refreshMembership();
      await loadPendingDecisions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to resolve checkpoint"
      );
    } finally {
      setResolvingCheckpointId(null);
    }
  }

  async function onGenerateHandoff() {
    if (!canGenerateHandoff || generatingHandoff) return;
    setGeneratingHandoff(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/handoff`,
        await withClerkRequestInit(getToken, { method: "POST" })
      );
      const data = (await res.json().catch(() => null)) as {
        event?: SessionEvent;
        error?: string;
      } | null;
      if (!res.ok || !data?.event) {
        throw new Error(data?.error ?? `Handoff failed (${res.status})`);
      }
      setEvents((prev) => mergeEvents(prev, [data.event!]));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate handoff brief"
      );
    } finally {
      setGeneratingHandoff(false);
    }
  }

  const loadMemory = useCallback(async () => {
    const res = await fetch(`/api/sessions/${sessionId}/memory`);
    if (!res.ok) return;
    const data = (await res.json()) as { facts?: RecalledMemoryFact[] };
    setMemoryFacts(data.facts ?? []);
  }, [sessionId]);

  useEffect(() => {
    void loadMemory();
  }, [loadMemory, events.length]);

  async function onExtractMemory() {
    if (!canGenerateHandoff || extractingMemory || memoryExtractLock.current) {
      return;
    }
    memoryExtractLock.current = true;
    setExtractingMemory(true);
    setError(null);
    setReuseNotice(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/memory`,
        await withClerkRequestInit(getToken, { method: "POST" })
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        inserted?: unknown[];
        alreadyExisted?: boolean;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Extract failed (${res.status})`);
      }
      if (data?.alreadyExisted) {
        setReuseNotice("Memory from this session already exists.");
      }
      await loadMemory();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to extract memory facts"
      );
    } finally {
      memoryExtractLock.current = false;
      setExtractingMemory(false);
    }
  }

  const loadTaskGraph = useCallback(async () => {
    const res = await fetch(`/api/sessions/${sessionId}/delegate`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      graph?: { id: string; goal: string; status: string } | null;
      nodes?: Array<{
        id: string;
        title: string;
        status: string;
        dependsOn: string[] | null;
        childSessionId: string | null;
        assignedToType: string;
      }>;
    };
    setTaskGraph(data.graph ?? null);
    setTaskNodes(data.nodes ?? []);
  }, [sessionId]);

  useEffect(() => {
    void loadTaskGraph();
  }, [loadTaskGraph]);

  async function onDelegate() {
    if (!canGenerateHandoff || delegating || !delegateGoal.trim()) return;
    setDelegating(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/delegate`,
        await withClerkRequestInit(getToken, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ goal: delegateGoal.trim() }),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        graph?: { id: string; goal: string; status: string };
        nodes?: typeof taskNodes;
      } | null;
      if (!res.ok || !data?.graph) {
        throw new Error(data?.error ?? `Delegate failed (${res.status})`);
      }
      setTaskGraph(data.graph);
      setTaskNodes(data.nodes ?? []);
      setDelegateGoal("");
      await loadEvents(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delegate goal");
    } finally {
      setDelegating(false);
    }
  }

  async function onCompleteNode(nodeId: string) {
    setCompletingNodeId(nodeId);
    setError(null);
    try {
      const res = await fetch(
        `/api/task-nodes/${nodeId}/complete`,
        await withClerkRequestInit(getToken, { method: "POST" })
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        graph?: { id: string; goal: string; status: string };
        nodes?: typeof taskNodes;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Complete failed (${res.status})`);
      }
      if (data?.graph) setTaskGraph(data.graph);
      if (data?.nodes) setTaskNodes(data.nodes);
      await loadEvents(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete node");
    } finally {
      setCompletingNodeId(null);
    }
  }

  async function onCompleteSession() {
    if (!canCompleteSession || completingSession) return;
    if (session?.status === "paused_checkpoint" || pendingDecisions.length > 0) {
      setError("Resolve the open checkpoint before completing this session.");
      return;
    }
    setCompletingSession(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/complete`,
        await withClerkRequestInit(getToken, { method: "POST" })
      );
      const data = (await res.json().catch(() => null)) as {
        session?: SessionDetail;
        error?: string;
      } | null;
      if (!res.ok || !data?.session) {
        throw new Error(data?.error ?? `Complete failed (${res.status})`);
      }
      setSession(data.session);
      setCompleteConfirmOpen(false);
      await loadEvents(0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to complete session"
      );
    } finally {
      setCompletingSession(false);
    }
  }

  async function onReopenSession() {
    if (!canReopenSession || reopeningSession) return;
    setReopeningSession(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/reopen`,
        await withClerkRequestInit(getToken, { method: "POST" })
      );
      const data = (await res.json().catch(() => null)) as {
        session?: SessionDetail;
        error?: string;
      } | null;
      if (!res.ok || !data?.session) {
        throw new Error(data?.error ?? `Reopen failed (${res.status})`);
      }
      setSession(data.session);
      await loadEvents(0);
      await refreshMembership();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reopen session"
      );
    } finally {
      setReopeningSession(false);
    }
  }

  async function onExtractPlaybook() {
    if (
      !canManageMembers ||
      extractingPlaybook ||
      !sessionCompleted ||
      playbookExtractLock.current
    ) {
      return;
    }
    playbookExtractLock.current = true;
    setExtractingPlaybook(true);
    setError(null);
    setReuseNotice(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/extract-playbook`,
        await withClerkRequestInit(getToken, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        })
      );
      const data = (await res.json().catch(() => null)) as {
        pattern?: { id: string; name: string };
        error?: string;
        alreadyExisted?: boolean;
      } | null;
      if (!res.ok || !data?.pattern) {
        throw new Error(data?.error ?? `Extract failed (${res.status})`);
      }
      setExtractedPatternId(data.pattern.id);
      if (data.alreadyExisted) {
        setReuseNotice("A playbook for this session already exists.");
      }
      await loadEvents(0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to extract playbook"
      );
    } finally {
      playbookExtractLock.current = false;
      setExtractingPlaybook(false);
    }
  }

  async function onInviteGuest() {
    if (!canManageMembers || invitingGuest) return;
    setInvitingGuest(true);
    setError(null);
    setGuestInviteUrl(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/guest-invites`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          role: guestRole,
          guest_org_name: guestOrgName.trim() || null,
          expires_in_hours: 72,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        invite?: { inviteUrl?: string };
        visibility?: string;
      } | null;
      if (!res.ok || !data?.invite?.inviteUrl) {
        throw new Error(data?.error ?? `Invite failed (${res.status})`);
      }
      setGuestInviteUrl(data.invite.inviteUrl);
      setSession((prev) =>
        prev
          ? { ...prev, visibility: data.visibility ?? "client_facing" }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to invite guest");
    } finally {
      setInvitingGuest(false);
    }
  }

  async function onInviteCollaborator() {
    if (!canManageMembers || invitingCollaborator) return;
    const email = collaboratorEmail.trim();
    if (!email) {
      setError("Enter an email for the external collaborator");
      return;
    }
    setInvitingCollaborator(true);
    setError(null);
    setCollaboratorInviteUrl(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/collaborator-invites`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email,
            role: collaboratorRole,
            external_org_name: collaboratorOrgName.trim() || null,
            expires_in_hours: 72,
          }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        invite?: { inviteUrl?: string };
        visibility?: string;
      } | null;
      if (!res.ok || !data?.invite?.inviteUrl) {
        throw new Error(data?.error ?? `Invite failed (${res.status})`);
      }
      setCollaboratorInviteUrl(data.invite.inviteUrl);
      setSession((prev) =>
        prev
          ? { ...prev, visibility: data.visibility ?? "client_facing" }
          : prev
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to invite external collaborator"
      );
    } finally {
      setInvitingCollaborator(false);
    }
  }

  async function markUnreadFrom(sequenceNumber: number) {
    setUnreadHold(sessionId);
    setLastReadSeq(sequenceNumber - 1);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/read-marker`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "unread", sequenceNumber }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        lastReadSeq?: number;
      } | null;
      if (!res.ok) {
        clearUnreadHold(sessionId);
        setLastReadSeq(null);
        toast(data?.error ?? "Could not mark this unread", { tone: "error" });
        return;
      }
      if (typeof data?.lastReadSeq === "number") {
        setLastReadSeq(data.lastReadSeq);
      }
    } catch {
      clearUnreadHold(sessionId);
      setLastReadSeq(null);
      toast("Could not mark this unread", { tone: "error" });
    }
  }

  async function confirmRemoveMember(member: SessionMember) {
    setRemovingUserId(member.userId);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/members/${member.userId}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        members?: SessionMember[];
      } | null;
      if (!res.ok) {
        toast(data?.error ?? "Could not remove this person", { tone: "error" });
        return;
      }
      if (data?.members) setMembers(data.members);
      setConfirmRemoveUserId(null);
      toast(`Removed ${memberDisplayName(member)}`);
    } finally {
      setRemovingUserId(null);
    }
  }

  async function confirmLeaveSession() {
    setLeaving(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/leave`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        toast(data?.error ?? "Could not leave this session", { tone: "error" });
        return;
      }
      window.location.assign("/sessions");
    } finally {
      setLeaving(false);
    }
  }

  async function confirmRevokeInvite(
    kind: "guest" | "collaborator",
    inviteId: string
  ) {
    setRevokingId(inviteId);
    try {
      const path =
        kind === "guest" ? "guest-invites" : "collaborator-invites";
      const res = await fetch(
        `/api/sessions/${sessionId}/${path}/${inviteId}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        toast(data?.error ?? "Could not revoke this invite", { tone: "error" });
        return;
      }
      setConfirmRevokeId(null);
      if (kind === "guest") {
        setOpenGuestInvites((rows) => rows.filter((row) => row.id !== inviteId));
      } else {
        setOpenCollaboratorInvites((rows) =>
          rows.filter((row) => row.id !== inviteId)
        );
      }
      toast("Invite revoked");
      void refreshMembership();
    } finally {
      setRevokingId(null);
    }
  }

  async function changeSessionRole(member: SessionMember, role: string) {
    if (!member.email || sessionRoleSavingId) return;
    setSessionRoleSavingId(member.userId);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: member.email, role }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        members?: SessionMember[];
      } | null;
      if (!res.ok) {
        toast(data?.error ?? "Could not change session role", { tone: "error" });
        return;
      }
      if (data?.members) setMembers(data.members);
      toast(`Session role updated to ${sessionRoleLabel(role)}`);
    } finally {
      setSessionRoleSavingId(null);
    }
  }

  async function onAddTeamMember() {
    if (!canManageMembers || addingMember) return;
    const email = memberEmail.trim();
    if (!email) {
      setError("Enter a teammate email to add");
      return;
    }
    setAddingMember(true);
    setError(null);
    setAddMemberNotice(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/members`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role: memberRole }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        members?: SessionMember[];
        member?: SessionMember | null;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Add member failed (${res.status})`);
      }
      if (data?.members) {
        setMembers(data.members);
      }
      const label =
        data?.member?.name ||
        data?.member?.email ||
        email;
      setAddMemberNotice(`Added ${label} as ${memberRole}`);
      setMemberEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add member");
    } finally {
      setAddingMember(false);
    }
  }

  const displayStream = isReplaying ? "" : streamText || completion;
  const showPendingUser = !isReplaying ? pendingUser : null;
  const currentController = control?.controller
    ? {
        userId: control.controller.userId,
        label:
          control.controller.name?.trim() ||
          control.controller.email?.trim() ||
          control.controller.userId.slice(0, 8),
        role: control.controller.role,
      }
    : null;

  const inputPlaceholder = isReplaying
    ? "Return to live to send messages"
    : sessionCompleted
      ? "Session completed — extract a playbook or browse Patterns"
      : sessionPaused
        ? "Session paused — resolve checkpoint to continue"
        : !isController && canWrite
          ? currentController
            ? `${currentController.label} is driving`
            : "Waiting for a controller…"
          : inputMode === "none"
            ? "View only"
            : inputMode === "suggest"
              ? "Suggest a next message…"
              : "Message the session…";
  const submitLabel = isStreaming
    ? "Streaming…"
    : inputMode === "suggest"
      ? "Suggest"
      : "Send";

  const statusLabel = sessionCompleted
    ? "Completed"
    : sessionPaused
      ? "Paused"
      : streamReady
        ? "Live"
        : "Connecting…";

  return (
    <main
      className="flex h-full min-h-0 flex-col overflow-hidden px-8 pt-7 max-lg:overflow-y-auto"
      data-section="sessions"
    >
      <header className="shrink-0 border-b border-[var(--border-subtle)] pb-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <button
            type="button"
            data-testid="share-session"
            className="order-last inline-flex h-9 items-center gap-2 rounded-[6px] border border-[#E6E2D9] bg-[#FBFAF7] px-3 text-sm font-medium text-[#141414]"
            onClick={() => setShareOpen(true)}
          >
            Share
            {requestCount > 0 ? (
              <span
                data-testid="share-request-badge"
                className="rounded-full bg-[#E85D33] px-1.5 text-xs text-white"
              >
                {requestCount}
              </span>
            ) : null}
          </button>
          <ShareDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            sessionId={sessionId}
            // `null` while access is still loading: defaulting to false would
            // show team sharing controls on a personal session.
            personal={accessInfo ? accessInfo.orgKind === "personal" : null}
            teamName={accessInfo?.orgName || "Team"}
            generalAccess={accessInfo?.generalAccess || session?.generalAccess || "private"}
            teamAccessRole={accessInfo?.teamAccessRole || session?.teamAccessRole || "observer"}
            members={members}
            canManage={Boolean(accessInfo?.canManageShare)}
            onChanged={() => {
              void refreshMembership();
            }}
          />
          <Dialog open={completeConfirmOpen} onOpenChange={setCompleteConfirmOpen}>
            <DialogContent className="bg-[#FBFAF7]" data-testid="complete-confirm">
              <DialogHeader>
                <DialogTitle>Complete this session?</DialogTitle>
                <DialogDescription>
                  No new messages or control changes. The timeline, memory, handoff, and branches stay available.
                </DialogDescription>
              </DialogHeader>
              {sessionPaused || pendingDecisions.length > 0 ? (
                <p
                  className="text-sm text-[#B42318]"
                  data-testid="complete-blocked"
                >
                  Resolve the open checkpoint before completing this session.
                </p>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCompleteConfirmOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  data-testid="complete-confirm-submit"
                  disabled={
                    completingSession ||
                    sessionPaused ||
                    pendingDecisions.length > 0
                  }
                  onClick={() => void onCompleteSession()}
                >
                  {completingSession ? "Completing…" : "Complete"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <div className="min-w-0 flex-1">
            <p className="page-eyebrow">Session</p>
            <h1 className="page-title mt-2 truncate">
              {session?.title?.trim() || "Untitled session"}
            </h1>
            {accessInfo?.source === "team" ? (
              <div
                className="mt-3 rounded-[6px] border border-[#E6E2D9] bg-[#FBFAF7] px-3 py-2 text-sm text-[#141414]"
                data-testid="implicit-access-banner"
              >
                You&apos;re viewing via team access ({accessInfo.role === "reviewer" ? "Reviewer" : "Observer"}).{" "}
                <span className="font-medium">Request to join</span>
                <div className="mt-2 flex items-center gap-2">
                  <Select value={joinRole} onValueChange={(value) => setJoinRole(value ?? "co_pilot")}>
                    <SelectTrigger data-testid="request-role" className="w-36">
                      <SelectValue>{joinRole.replaceAll("_", " ")}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pilot">Pilot</SelectItem>
                      <SelectItem value="co_pilot">Co-Pilot</SelectItem>
                      <SelectItem value="reviewer">Reviewer</SelectItem>
                    </SelectContent>
                  </Select>
                  <button
                    type="button"
                    data-testid="request-to-join"
                    className="text-sm font-medium text-[#E85D33]"
                    onClick={() => {
                      void fetch(`/api/sessions/${sessionId}/access-requests`, {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ requested_role: joinRole }),
                      }).then(() => toast("Request sent"));
                    }}
                  >
                    Request to join
                  </button>
                </div>
              </div>
            ) : null}
            {accessInfo?.source === "team_admin" ? (
              <div
                className="mt-3 rounded-[6px] border border-[#E6E2D9] bg-[#FBFAF7] px-3 py-2 text-sm text-[#141414]"
                data-testid="implicit-access-banner"
              >
                You can see every team session as Team Admin/Owner.{" "}
                <span className="font-medium">Join session</span>
                <p className="mt-1" data-testid="admin-access-recorded">
                  {TEAM_ADMIN_RECORDED_NOTE}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <Select
                    value={adminJoinRole}
                    onValueChange={(value) => setAdminJoinRole(value ?? "observer")}
                  >
                    <SelectTrigger data-testid="join-role" className="w-36">
                      <SelectValue>{adminJoinRole.replaceAll("_", " ")}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pilot">Pilot</SelectItem>
                      <SelectItem value="co_pilot">Co-Pilot</SelectItem>
                      <SelectItem value="reviewer">Reviewer</SelectItem>
                      <SelectItem value="observer">Observer</SelectItem>
                      <SelectItem value="auditor">Auditor</SelectItem>
                    </SelectContent>
                  </Select>
                  <button
                    type="button"
                    data-testid="join-session"
                    className="text-sm font-medium text-[#E85D33]"
                    onClick={() => {
                      void fetch(`/api/sessions/${sessionId}/join`, {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ role: adminJoinRole }),
                      }).then(async (res) => {
                        if (res.ok) await refreshMembership();
                      });
                    }}
                  >
                    Join session
                  </button>
                </div>
                <p className="mt-1 text-xs text-[#8A8780]" data-testid="viewing-presence">
                  viewing
                </p>
              </div>
            ) : null}
            <div className="session-meta-line mt-4">
              {sessionCompleted ? (
                <>
                  <span
                    data-testid="session-completed-badge"
                    className="meta-pill"
                  >
                    <span className="meta-pill-dot" aria-hidden />
                    Completed
                  </span>
                  {extractedPatternId ? (
                    <Link
                      href="/settings/patterns"
                      className="text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                      data-testid="extracted-playbook-link"
                    >
                      View playbook
                    </Link>
                  ) : null}
                  {session?.orgId ? (
                    <Link
                      href={`/settings/team?org=${session.orgId}`}
                      className="text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                      data-testid="session-org-settings-link"
                    >
                      Organization
                    </Link>
                  ) : null}
                </>
              ) : (
                <span
                  className={`meta-pill ${
                    sessionPaused
                      ? "meta-pill-attention"
                      : streamReady
                        ? "meta-pill-live"
                        : ""
                  }`}
                  data-testid="session-live-status"
                  data-state={
                    sessionCompleted
                      ? "completed"
                      : sessionPaused
                        ? "paused"
                        : streamReady
                          ? "live"
                          : "connecting"
                  }
                >
                  <span
                    className={`meta-pill-dot ${streamReady && !sessionPaused ? "meta-pill-dot-pulse" : ""}`}
                    aria-hidden
                  />
                  {statusLabel}
                </span>
              )}
              {taskGraph && taskGraph.status !== "completed" ? (
                <span
                  className="meta-pill meta-pill-attention"
                  data-testid="delegation-status"
                  title={taskGraph.goal}
                >
                  Delegating
                  {taskNodes.length > 0
                    ? ` · ${taskNodes.filter((node) => node.status === "completed").length}/${taskNodes.length}`
                    : ` · ${taskGraph.status.replaceAll("_", " ")}`}
                </span>
              ) : null}
              {membership?.role ? (
                <span className="meta-pill">
                  <span className="text-[var(--text-tertiary)]">You</span>
                  <span className="capitalize">
                    {membership.role.replaceAll("_", " ")}
                  </span>
                </span>
              ) : null}
              <span
                data-testid="session-cost-meter"
                className="meta-pill font-mono tabular-nums"
                title="Total AI cost for this session so far"
              >
                ${formatUsd(sessionCostUsd)}
              </span>
              {session?.visibility === "client_facing" ? (
                <>
                  <MetaPill tone="warn">
                    <span data-testid="client-facing-banner">Client-facing</span>
                  </MetaPill>
                </>
              ) : null}
              {activeTemplate ? (
                <span className="meta-pill">
                  <span data-testid="session-template-badge">
                    Template · {activeTemplate.replaceAll("_", " ")}
                  </span>
                </span>
              ) : hasOrgCustomTemplate ? (
                <span className="meta-pill">
                  <span data-testid="session-template-badge">
                    Custom session type
                  </span>
                </span>
              ) : null}
            </div>
            <div className="mt-3 w-full max-w-3xl">
              <SessionControlBar
                control={control}
                membership={membership}
                members={members}
                busy={takingControl}
                disabled={sessionCompleted || isReplaying}
                onTake={() => void onTakeControl()}
                onRequest={() => void onRequestControl()}
                onCancel={(id) => void onCancelControl(id)}
                onRelease={() => void onReleaseControl()}
                onRevoke={() => void onRevokeControl()}
                onRespond={(id, d) => void onRespondControl(id, d)}
                onHandTo={(id) => void onHandControlTo(id)}
                onModeChange={(mode) => void onControlModeChange(mode)}
                onOpenRoles={() => setRolesDrawerOpen(true)}
              />
            </div>
            {session?.parentSessionId ? (
              <p className="text-meta mt-3 opacity-80">
                Branched from{" "}
                <Link
                  href={`/sessions/${session.parentSessionId}`}
                  className="underline hover:text-[var(--foreground)]"
                >
                  parent
                </Link>
                {session.forkedFromEventSeq != null
                  ? ` @ #${session.forkedFromEventSeq}`
                  : ""}
                {" · "}
                <Link
                  href={`/sessions/compare?left=${session.parentSessionId}&right=${sessionId}`}
                  className="underline hover:text-[var(--foreground)]"
                >
                  Compare
                </Link>
              </p>
            ) : null}
            {roleNotice ? (
              <div
                className="mt-4 rounded-[6px] border border-[#E6E2D9] bg-[#F7F5F0] px-4 py-3 text-sm text-[#141414]"
                data-testid="role-change-banner"
                role="status"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">
                    You&apos;re now a {ROLE_META[roleNotice.role].label}.
                  </p>
                  <button
                    type="button"
                    className="shrink-0 text-xs font-medium text-[#5C5A55]"
                    data-testid="dismiss-role-notice"
                    onClick={dismissRoleNotice}
                  >
                    Dismiss
                  </button>
                </div>
                <p className="mt-1 text-[#5C5A55]">
                  {ROLE_META[roleNotice.role].whoFor}
                </p>
                <ul className="mt-2 list-disc space-y-0.5 pl-4">
                  {ROLE_META[roleNotice.role].can.slice(0, 3).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {childBranches.length > 0 ? (
              <p className="text-meta mt-1.5 opacity-80">
                Branches:{" "}
                {childBranches.map((b, i) => (
                  <span key={b.id}>
                    {i > 0 ? ", " : null}
                    <Link
                      href={`/sessions/${b.id}`}
                      className="underline hover:text-[var(--foreground)]"
                    >
                      @{b.forkedFromEventSeq}
                    </Link>
                    {canMerge ? (
                      <>
                        {" "}
                        (
                        <Link
                          href={`/sessions/compare?left=${sessionId}&right=${b.id}`}
                          className="underline hover:text-[var(--foreground)]"
                        >
                          compare/merge
                        </Link>
                        )
                      </>
                    ) : null}
                  </span>
                ))}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 lg:mt-[1.375rem]">
            <div role="toolbar" aria-label="Session actions" className="session-toolbar">
            <a
              href={`/api/sessions/${sessionId}/audit-export`}
              data-testid="export-audit-log"
              className="inline-flex h-8 items-center rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
            >
              Export audit log
            </a>
            {canGenerateHandoff ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="generate-handoff"
                disabled={generatingHandoff || isReplaying}
                onClick={() => void onGenerateHandoff()}
              >
                <FileText aria-hidden strokeWidth={1.75} />
                {generatingHandoff ? "Generating…" : "Handoff"}
              </Button>
            ) : null}
            {canGenerateHandoff ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="extract-memory"
                disabled={extractingMemory || isReplaying}
                onClick={() => void onExtractMemory()}
              >
                <Brain aria-hidden strokeWidth={1.75} />
                {extractingMemory ? "Extracting…" : "Memory"}
              </Button>
            ) : null}
            {canCompleteSession && !sessionCompleted ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="complete-session"
                disabled={completingSession}
                onClick={() => setCompleteConfirmOpen(true)}
              >
                <CircleCheck aria-hidden strokeWidth={1.75} />
                Complete
              </Button>
            ) : null}
            {canReopenSession && sessionCompleted ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="reopen-session"
                disabled={reopeningSession}
                onClick={() => void onReopenSession()}
              >
                <CircleCheck aria-hidden strokeWidth={1.75} />
                {reopeningSession ? "Reopening…" : "Reopen"}
              </Button>
            ) : null}
            {canManageMembers && sessionCompleted ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="make-repeatable"
                disabled={extractingPlaybook || isReplaying}
                onClick={() => void onExtractPlaybook()}
              >
                <Repeat2 aria-hidden strokeWidth={1.75} />
                {extractingPlaybook ? "Extracting…" : "Make repeatable"}
              </Button>
            ) : null}
            </div>
            <span
              className="rounded-[var(--radius)] border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-tertiary)]"
              title={sessionId}
            >
              {sessionId.slice(0, 8)}
            </span>
          </div>
        </div>
      </header>

      {error ? (
        <p className="mt-4 rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}
      {reuseNotice ? (
        <p
          role="status"
          data-testid="already-exists"
          className="mt-4 rounded-[6px] border border-[#E6E2D9] bg-[#F7F5F0] px-3.5 py-2.5 text-sm text-[#141414]"
        >
          {reuseNotice}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* PRIMARY — chat column */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col max-lg:min-h-[34rem] lg:pr-6">
          {sessionPaused && !isReplaying ? (
            <p
              id="checkpoint-paused"
              data-testid="checkpoint-paused"
              className="mt-4 rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2 text-sm text-[var(--danger)]"
            >
              Session paused — a checkpoint is waiting for resolution. New
              messages are blocked until it is approved or rejected.
            </p>
          ) : null}

          {shownPendingDecisions.length > 0 ? (
            <div className="mt-4 rounded-[var(--radius-card)] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-2 text-xs text-[var(--warn)]">
              {shownPendingDecisions.length} pending decision
              {shownPendingDecisions.length === 1 ? "" : "s"}
              {isReplaying ? " (as of scrub)" : ""} — see Governance in the
              side rail.
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto px-1 py-6">
            <div
              className="mx-auto mb-4 w-full max-w-3xl"
              data-testid="timeline-legend"
            >
              <button
                type="button"
                onClick={() => setLegendOpen((v) => !v)}
                className="text-[11px] text-[#5C5A55] hover:text-[#141414]"
              >
                {legendOpen ? "Hide legend" : "Show legend"}
              </button>
              {legendOpen ? (
                <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                  {TIMELINE_LEGEND.map((item) => (
                    <li
                      key={item.id}
                      className="inline-flex items-center gap-1.5 text-[11px] text-[#141414]"
                    >
                      <span
                        aria-hidden
                        className="inline-block h-3 w-[3px]"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.label}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {loading ? (
              <p className="mx-auto w-full max-w-3xl text-sm text-[var(--muted-foreground)]">
                Loading messages…
              </p>
            ) : visibleEvents.length === 0 &&
              !showPendingUser &&
              !displayStream ? (
              <div className="mx-auto mt-6 flex max-w-sm flex-col items-center text-center">
                <span className="flex size-10 items-center justify-center rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--accent)]">
                  <MessagesSquare aria-hidden className="size-5" strokeWidth={1.75} />
                </span>
                <p className="mt-4 text-sm leading-relaxed text-[var(--muted-foreground)]">
                  {activeTemplate
                    ? "No messages yet. Use the side panels or send a message."
                    : "No messages yet. Send one to start the turn."}
                </p>
              </div>
            ) : (
              <ul className="mx-auto flex w-full max-w-3xl flex-col gap-5">
                {visibleEvents.map((event) => {
                  if (
                    event.eventType === "role_change" ||
                    event.eventType === "session_completed" ||
                    event.eventType === "session_reopened" ||
                    event.eventType.startsWith("control_")
                  ) {
                    return (
                      <TimelineItem key={event.id} event={event} showNew={event.sequenceNumber === unreadDividerSeq} className="flex flex-col items-center gap-1 py-1">
                        <p
                          data-testid={
                            event.eventType.startsWith("control_")
                              ? "control-event"
                              : "role-change-event"
                          }
                          className="max-w-[90%] rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-center text-[12px] text-[var(--muted-foreground)]"
                        >
                          #{event.sequenceNumber} · {eventContent(event)}
                        </p>
                      </TimelineItem>
                    );
                  }

                  if (event.eventType === "handoff_brief") {
                    const since =
                      typeof event.payload.since_sequence === "number"
                        ? event.payload.since_sequence
                        : 0;
                    const through =
                      typeof event.payload.through_sequence === "number"
                        ? event.payload.through_sequence
                        : event.sequenceNumber;
                    const eventCount =
                      typeof event.payload.event_count === "number"
                        ? event.payload.event_count
                        : null;
                    const brief = mockDisplay(eventContent(event));

                    return (
                      <TimelineItem key={event.id} event={event} showNew={event.sequenceNumber === unreadDividerSeq} className="flex flex-col gap-1">
                        <div
                          data-testid="handoff-brief-card"
                          className="relative w-full max-w-[90%] rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] px-5 py-4 text-[14px] leading-relaxed text-[var(--foreground)]"
                        >
                          {brief.isMock ? (
                            <span className="absolute top-2 right-2 text-[10px] text-[var(--text-tertiary)]">
                              mock
                            </span>
                          ) : null}
                          <p className="mb-1.5 text-[12px] font-medium text-[var(--muted-foreground)]">
                            Handoff brief · #{event.sequenceNumber}
                          </p>
                          <p className="mb-3 text-[13px] text-[var(--muted-foreground)]">
                            Events{" "}
                            {since === 0 ? "from start" : `after #${since}`}{" "}
                            through #{through}
                            {eventCount != null
                              ? ` · ${eventCount} events`
                              : ""}
                          </p>
                          <MessageText className="leading-relaxed">
                            {brief.text}
                          </MessageText>
                        </div>
                      </TimelineItem>
                    );
                  }

                  if (event.eventType === "manager_brief") {
                    const facts = Array.isArray(event.payload.recalled_facts)
                      ? event.payload.recalled_facts
                      : [];
                    return (
                      <TimelineItem key={event.id} event={event} showNew={event.sequenceNumber === unreadDividerSeq} className="flex flex-col gap-1">
                        <div
                          data-testid="manager-brief-card"
                          className="w-full max-w-[90%] rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] px-5 py-4 text-[14px] leading-relaxed text-[var(--foreground)]"
                        >
                          <p className="mb-1.5 text-[12px] font-medium text-[var(--muted-foreground)]">
                            Chief of Staff · #{event.sequenceNumber}
                          </p>
                          <p className="mb-3 text-[13px] text-[var(--muted-foreground)]">
                            {typeof event.payload.note === "string"
                              ? event.payload.note
                              : "Planning recall"}
                          </p>
                          {facts.length === 0 ? (
                            <p className="text-[13px] text-[var(--muted-foreground)]">
                              No curated memory facts matched this goal.
                            </p>
                          ) : (
                            <ul className="space-y-1 text-xs">
                              {facts.map((f, i) => {
                                const fact =
                                  f &&
                                  typeof f === "object" &&
                                  "fact" in f &&
                                  typeof (f as { fact: unknown }).fact ===
                                    "string"
                                    ? (f as { fact: string }).fact
                                    : JSON.stringify(f);
                                return <li key={i}>• {fact}</li>;
                              })}
                            </ul>
                          )}
                        </div>
                      </TimelineItem>
                    );
                  }

                  if (event.eventType === "delegation_synthesis") {
                    const synth = mockDisplay(eventContent(event));
                    return (
                      <TimelineItem key={event.id} event={event} showNew={event.sequenceNumber === unreadDividerSeq} className="flex flex-col gap-1">
                        <div
                          data-testid="delegation-synthesis-card"
                          className="relative w-full max-w-[90%] rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] px-5 py-4 text-[14px] leading-relaxed text-[var(--foreground)]"
                        >
                          {synth.isMock ? (
                            <span className="absolute top-2 right-2 text-[10px] text-[var(--text-tertiary)]">
                              mock
                            </span>
                          ) : null}
                          <p className="mb-1.5 text-[12px] font-medium text-[var(--muted-foreground)]">
                            Delegation synthesis · #{event.sequenceNumber}
                          </p>
                          <MessageText>{synth.text}</MessageText>
                        </div>
                      </TimelineItem>
                    );
                  }

                  if (event.eventType === "checkpoint_raised") {
                    const requiredRole =
                      typeof event.payload.required_role === "string"
                        ? event.payload.required_role
                        : null;
                    const canResolveCheckpoint =
                      !isReplaying &&
                      requiredRole != null &&
                      membership?.role === requiredRole;
                    const reason =
                      typeof event.payload.reason === "string"
                        ? event.payload.reason
                        : "Checkpoint raised";
                    const policyName =
                      typeof event.payload.policy_name === "string"
                        ? event.payload.policy_name
                        : "Policy";

                    return (
                      <TimelineItem key={event.id} event={event} showNew={event.sequenceNumber === unreadDividerSeq} className="flex flex-col gap-1">
                        <div
                          data-testid="checkpoint-card"
                          className="w-full max-w-[90%] rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-5 py-4 text-sm text-[var(--foreground)]"
                        >
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--danger)]">
                            Checkpoint · #{event.sequenceNumber}
                          </p>
                          <p className="font-medium">{policyName}</p>
                          <p className="mt-1 text-sm">{reason}</p>
                          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                            Requires role: {requiredRole ?? "—"}
                          </p>
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              disabled={
                                !canResolveCheckpoint ||
                                resolvingCheckpointId === event.id ||
                                sessionCompleted
                              }
                              onClick={() =>
                                void onResolveCheckpoint(event, "approve")
                              }
                              className="h-8 rounded-[var(--radius)] bg-[var(--accent)] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={
                                !canResolveCheckpoint ||
                                resolvingCheckpointId === event.id ||
                                sessionCompleted
                              }
                              onClick={() =>
                                void onResolveCheckpoint(event, "reject")
                              }
                              className="h-8 rounded-[var(--radius)] border border-[var(--danger-border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-bg)] disabled:opacity-40"
                            >
                              Reject
                            </button>
                          </div>
                          {sessionCompleted ? (
                            <p className="mt-2 text-[11px] text-[var(--muted-foreground)]">
                              This session is completed.
                            </p>
                          ) : !canResolveCheckpoint ? (
                            <p className="mt-2 text-[11px] text-[var(--muted-foreground)]">
                              Waiting for a {requiredRole} to resolve.
                            </p>
                          ) : null}
                        </div>
                      </TimelineItem>
                    );
                  }

                  if (event.eventType === "suggestion") {
                    return (
                      <TimelineItem key={event.id} event={event} showNew={event.sequenceNumber === unreadDividerSeq} className="flex flex-col gap-1">
                        <div className="w-full max-w-[90%] rounded-[var(--radius-card)] border border-dashed border-[var(--warn-border)] bg-[var(--warn-bg)] px-5 py-3.5 text-sm text-[var(--foreground)]">
                          <p className="mb-1 text-[10px] uppercase tracking-wide text-[var(--warn)]">
                            Suggestion · #{event.sequenceNumber}
                          </p>
                          <MessageText>{eventContent(event)}</MessageText>
                          {canResolve ? (
                            <div className="mt-2 flex gap-2">
                              <button
                                type="button"
                                disabled={
                                  isStreaming || resolvingId === event.id
                                }
                                onClick={() => void onAcceptSuggestion(event)}
                                className="rounded-md bg-[var(--warn)] px-2.5 py-1 text-xs text-[var(--background)] disabled:opacity-50"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={
                                  isStreaming || resolvingId === event.id
                                }
                                onClick={() => void onDismissSuggestion(event)}
                                className="rounded-md border border-[var(--warn-border)] bg-transparent px-2.5 py-1 text-xs text-[var(--warn)] disabled:opacity-50"
                              >
                                Dismiss
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </TimelineItem>
                    );
                  }

                  const userSide = isUserSide(event);
                  const rawContent = eventContent(event);
                  const { isMock, text: bubbleText } = mockDisplay(rawContent);
                  const timeLabel = event.createdAt
                    ? new Date(event.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : null;
                  const bubbleVariant = userSide ? "sent" : "received";
                  const avatarFallback = userSide
                    ? (() => {
                        const self = members.find(
                          (m) => m.userId === membership?.userId
                        );
                        return self ? memberInitials(self) : "YO";
                      })()
                    : "AI";
                  return (
                    <TimelineItem key={event.id} event={event} showNew={event.sequenceNumber === unreadDividerSeq} className="group list-none">
                      <ChatBubble variant={bubbleVariant}>
                        <ChatBubbleAvatar
                          fallback={avatarFallback}
                          sent={userSide}
                          icon={
                            userSide ? undefined : (
                              <Bot className="size-3.5" strokeWidth={2} />
                            )
                          }
                        />
                        <div
                          className={`flex min-w-0 max-w-[min(80%,34rem)] flex-col ${userSide ? "items-end" : "items-start"}`}
                        >
                          <ChatBubbleMessage variant={bubbleVariant}>
                            <MessageText>{bubbleText}</MessageText>
                          </ChatBubbleMessage>
                          <div
                            className={`mt-1.5 flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-[var(--text-tertiary)] ${
                              userSide ? "justify-end" : "justify-start"
                            }`}
                          >
                            <span>
                              <span className="font-medium text-[var(--muted-foreground)]">
                                {userSide ? "You" : "Agent"}
                              </span>{" "}
                              · #{event.sequenceNumber}
                            </span>
                            {timeLabel ? <span>· {timeLabel}</span> : null}
                            {isMock ? (
                              <span className="text-[10px] text-[var(--text-tertiary)]">
                                mock
                              </span>
                            ) : null}
                            {(event.eventType === "user_message" ||
                              event.eventType === "agent_message") &&
                            accessInfo?.source === "member" ? (
                              <button
                                type="button"
                                data-testid={`mark-unread-${event.sequenceNumber}`}
                                onClick={() =>
                                  void markUnreadFrom(event.sequenceNumber)
                                }
                                className="ml-0.5 rounded px-1 py-px opacity-0 transition-opacity group-hover:opacity-100 hover:text-[var(--foreground)]"
                              >
                                Mark unread
                              </button>
                            ) : null}
                            {canBranch ? (
                              <button
                                type="button"
                                data-testid={`branch-from-${event.sequenceNumber}`}
                                disabled={
                                  branchingSeq === event.sequenceNumber
                                }
                                onClick={() => void onBranchFromEvent(event)}
                                title="Branch from here"
                                className="ml-0.5 rounded px-1 py-px opacity-0 transition-opacity group-hover:opacity-100 hover:text-[var(--foreground)] disabled:opacity-40"
                              >
                                {branchingSeq === event.sequenceNumber
                                  ? "Branching…"
                                  : "⑂ Branch"}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </ChatBubble>
                    </TimelineItem>
                  );
                })}

                {showPendingUser ? (
                  <li className="list-none">
                    <ChatBubble variant="sent">
                      <ChatBubbleAvatar fallback="YO" sent />
                      <div className="flex min-w-0 max-w-[min(80%,34rem)] flex-col items-end">
                        <ChatBubbleMessage variant="sent">
                          <MessageText>{showPendingUser}</MessageText>
                        </ChatBubbleMessage>
                        <p className="mt-1 px-1 text-[11px] text-[var(--text-tertiary)]">
                          You · sending
                        </p>
                      </div>
                    </ChatBubble>
                  </li>
                ) : null}

                {!isReplaying && (isStreaming || displayStream) ? (
                  <li className="list-none">
                    <ChatBubble variant="received">
                      <ChatBubbleAvatar
                        fallback="AI"
                        icon={<Bot className="size-3.5" strokeWidth={2} />}
                      />
                      <div className="flex min-w-0 max-w-[min(80%,34rem)] flex-col items-start">
                        <ChatBubbleMessage
                          variant="received"
                          data-testid="streaming-agent"
                        >
                          <MessageText>
                            {displayStream || (isStreaming ? "…" : "")}
                          </MessageText>
                        </ChatBubbleMessage>
                        <p className="mt-1 px-1 text-[11px] text-[var(--text-tertiary)]">
                          Agent · {isStreaming ? "typing…" : "delivered"}
                        </p>
                      </div>
                    </ChatBubble>
                  </li>
                ) : null}
              </ul>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="composer-zone">
          {composerBlock ? (
            <div
              data-testid="composer-block"
              data-reason={composerBlock.reason}
              className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-[8px] border border-[#E6E2D9] bg-[#F7F5F0] px-3 py-2.5 text-[13px] text-[#141414]"
            >
              <p>{composerBlock.sentence}</p>
              {composerBlock.action && composerBlock.actionLabel ? (
                composerBlock.action === "budget_settings" ? (
                  <Link
                    href="/settings/team"
                    data-testid="composer-action"
                    className="shrink-0 text-[13px] font-medium text-[#E85D33]"
                  >
                    {composerBlock.actionLabel}
                  </Link>
                ) : (
                  <button
                    type="button"
                    data-testid="composer-action"
                    className="shrink-0 text-[13px] font-medium text-[#E85D33]"
                    onClick={() => {
                      if (composerBlock.action === "take_control") {
                        void onTakeControl();
                      } else if (composerBlock.action === "request_control") {
                        void onRequestControl();
                      } else if (composerBlock.action === "view_checkpoint") {
                        document
                          .getElementById("checkpoint-paused")
                          ?.scrollIntoView({ behavior: "smooth" });
                      } else if (composerBlock.action === "back_to_live") {
                        setReplayThroughSeq(null);
                      }
                    }}
                  >
                    {composerBlock.actionLabel}
                  </button>
                )
              ) : null}
            </div>
          ) : (
          <form onSubmit={onSubmit} className="composer mx-auto w-full max-w-3xl">
            <Textarea
              ref={composerRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onComposerKeyDown}
              placeholder={inputPlaceholder}
              disabled={isStreaming || loading || !inputEnabled}
              className="max-h-40 min-h-9 min-w-0 flex-1 resize-none overflow-y-auto rounded-none border-0 bg-transparent px-2.5 py-[0.4375rem] text-[15px] shadow-none focus-visible:border-0 focus-visible:ring-0 disabled:bg-transparent"
            />
            <Button
              type="submit"
              disabled={
                isStreaming || loading || !draft.trim() || !inputEnabled
              }
              className="btn-section h-9 shrink-0 rounded-[var(--radius)] px-4 text-sm font-medium"
            >
              {submitLabel}
            </Button>
          </form>
          )}
          {!composerBlock && !isController && canWrite && !sessionPaused && !sessionCompleted && !isReplaying ? (
            <ControlComposerHint
              control={control}
              membership={membership}
              onTake={() => void onTakeControl()}
              onRequest={() => void onRequestControl()}
            />
          ) : null}
          {showFirstSessionHint ? (
            <div
              data-testid="first-session-hint"
              className="mx-auto mt-2.5 flex w-full max-w-3xl items-center gap-2 px-1 text-xs text-[var(--muted-foreground)]"
            >
              <p className="min-w-0 flex-1 leading-snug">
                Tip: open{" "}
                <span className="text-[var(--foreground)]">People</span> to
                invite a teammate, or hover a message and try{" "}
                <span className="text-[var(--foreground)]">Branch</span>.
              </p>
              <button
                type="button"
                disabled={dismissingHint}
                data-testid="dismiss-first-session-hint"
                onClick={() => {
                  void (async () => {
                    setDismissingHint(true);
                    try {
                      const res = await fetch("/api/me/hints", {
                        method: "PATCH",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({
                          action: "dismiss_first_session",
                        }),
                      });
                      if (res.ok) {
                        setShowFirstSessionHint(false);
                      }
                    } finally {
                      setDismissingHint(false);
                    }
                  })();
                }}
                className="shrink-0 rounded px-1.5 py-0.5 text-xs text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] disabled:opacity-50"
                aria-label="Dismiss tip"
              >
                Got it
              </button>
            </div>
          ) : null}
          </div>
        </div>

        {/* SECONDARY — side rail */}
        <aside className="flex w-full shrink-0 flex-col gap-0 border-[var(--border-subtle)] py-6 max-lg:border-t lg:w-[21rem] lg:max-h-full lg:overflow-y-auto lg:border-l lg:pl-6">
          {/* PEOPLE */}
          {/* PEOPLE */}
          <section
            data-testid="members-panel"
            data-rail="people"
            className="rail-panel space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="rail-panel-title">People</h2>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-testid="open-roles-drawer"
                  onClick={() => setRolesDrawerOpen(true)}
                  className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  title="Roles & permissions"
                >
                  <CircleHelp aria-hidden className="size-3.5" strokeWidth={1.75} />
                  Roles
                </Button>
                {canManageMembers && !isReplaying ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-testid="open-invite-modal"
                    onClick={() => {
                      setInviteTab(personalWorkspace ? "guest" : "team");
                      setInviteModalOpen(true);
                    }}
                    className="h-7 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  >
                    + Invite
                  </Button>
                ) : null}
              </div>
            </div>
            {members.length > 0 ? (
              <ul className="space-y-1" data-testid="member-badges">
                {members.map((member) => {
                  const isControllerMember =
                    currentController?.userId === member.userId;
                  const display = memberDisplayName(member);
                  return (
                    <li
                      key={member.userId}
                      data-testid={
                        isControllerMember
                          ? "member-badge-active-pilot"
                          : member.isExternal
                            ? "member-badge-external"
                            : member.isGuest
                              ? "member-badge-guest"
                              : `member-badge-${member.role}`
                      }
                      className={`flex items-center gap-2 rounded-md px-1.5 py-1 ${
                        isControllerMember
                          ? "bg-[var(--surface-hover)]"
                          : "hover:bg-[var(--surface-hover)]"
                      }`}
                      title={
                        member.orgRole && workspace?.name
                          ? `${formatTeamRole(member.orgRole)} in ${workspace.name} · ${sessionRoleLabel(member.role)} in this session`
                          : memberRoleLabel(member) +
                            " · " +
                            (member.email ?? member.userId) +
                            (isControllerMember ? " · driving" : "")
                      }
                    >
                      <Avatar size="sm">
                        <AvatarFallback
                          className={`text-[10px] font-semibold ${roleBadgeClass(member.role)}`}
                        >
                          {memberInitials(member)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-[var(--foreground)]">
                          {display}
                          {member.userId === membership?.userId ? " (you)" : ""}
                        </p>
                        {member.email && member.name?.trim() ? (
                          <p className="text-meta truncate text-[11px]">
                            {member.email}
                          </p>
                        ) : null}
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {canManageMembers &&
                          member.email &&
                          member.role !== "owner" &&
                          member.userId !== membership?.userId &&
                          !member.isGuest &&
                          !member.isExternal ? (
                            <span className="inline-flex items-center gap-1">
                              <Select
                                value={member.role}
                                disabled={sessionRoleSavingId === member.userId}
                                onValueChange={(value) => {
                                  if (
                                    typeof value === "string" &&
                                    value !== member.role
                                  ) {
                                    void changeSessionRole(member, value);
                                  }
                                }}
                              >
                                <SelectTrigger
                                  data-testid="session-role-select"
                                  size="sm"
                                  className="h-6 min-w-[7.5rem] text-[11px]"
                                >
                                  {sessionRoleLabel(member.role)}
                                </SelectTrigger>
                                <SelectContent>
                                  {SESSION_ROLE_OPTIONS.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {sessionRoleSavingId === member.userId ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : null}
                            </span>
                          ) : (
                          <span
                            className="origin-left scale-90"
                            title={
                              isRole(member.role)
                                ? ROLE_META[member.role].whoFor
                                : undefined
                            }
                          >
                            <RoleBadge role={member.role} />
                          </span>
                          )}
                          {member.isExternal ? (
                            <span className="text-[11px] text-[var(--muted-foreground)]">
                              External
                              {member.guestOrgName?.trim()
                                ? ` · ${member.guestOrgName.trim()}`
                                : ""}
                            </span>
                          ) : null}
                          {member.isGuest ? (
                            <span className="text-[11px] text-[var(--muted-foreground)]">
                              Guest
                            </span>
                          ) : null}
                          {isControllerMember ? (
                            <span className="text-[11px] text-[var(--muted-foreground)]">
                              driving
                            </span>
                          ) : null}
                        </div>
                        {accessInfo?.canManageShare &&
                        member.role !== "owner" &&
                        member.userId !== membership?.userId ? (
                          confirmRemoveUserId === member.userId ? (
                            <div
                              data-testid="confirm-remove-session-member"
                              className="mt-1 rounded-md border border-[#E6E2D9] bg-[#F7F5F0] p-2"
                            >
                              <p className="text-xs text-[#141414]">
                                Remove {display} from this session?
                              </p>
                              <div className="mt-1 flex gap-2">
                                <button
                                  type="button"
                                  className="text-xs text-[#5C5A55]"
                                  onClick={() => setConfirmRemoveUserId(null)}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  data-testid="confirm-remove-session-member-button"
                                  disabled={removingUserId === member.userId}
                                  onClick={() => void confirmRemoveMember(member)}
                                  className="rounded-[4px] border border-red-300 bg-white px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 disabled:opacity-50"
                                >
                                  {removingUserId === member.userId
                                    ? "Removing…"
                                    : "Remove"}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              data-testid="remove-session-member"
                              onClick={() => setConfirmRemoveUserId(member.userId)}
                              className="mt-1 rounded-[4px] border border-[#E6E2D9] px-2 py-0.5 text-[11px] text-red-700 hover:border-red-300 hover:bg-red-50"
                            >
                              Remove
                            </button>
                          )
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-[var(--muted-foreground)]">
                No members loaded.
              </p>
            )}
            {accessInfo?.source === "member" || accessInfo?.source === "guest" ? (
              <div className="pt-1">
                {leaveConfirm ? (
                  <div
                    data-testid="confirm-leave-session"
                    className="rounded-md border border-[#E6E2D9] bg-[#F7F5F0] p-2"
                  >
                    <p className="text-xs text-[#141414]">Leave this session?</p>
                    <div className="mt-1 flex gap-2">
                      <button
                        type="button"
                        className="text-xs text-[#5C5A55]"
                        onClick={() => setLeaveConfirm(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        data-testid="confirm-leave-session-button"
                        disabled={leaving}
                        onClick={() => void confirmLeaveSession()}
                        className="rounded-[4px] border border-red-300 bg-white px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        {leaving ? "Leaving…" : "Leave session"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="leave-session"
                    onClick={() => setLeaveConfirm(true)}
                    className="rounded-[4px] border border-[#E6E2D9] px-2 py-0.5 text-[11px] text-red-700 hover:border-red-300 hover:bg-red-50"
                  >
                    Leave session
                  </button>
                )}
              </div>
            ) : null}
            {openGuestInvites.length > 0 || openCollaboratorInvites.length > 0 ? (
              <ul className="space-y-1 pt-1" data-testid="open-invites">
                {openGuestInvites.map((invite) => (
                  <li key={invite.id} className="text-xs text-[#5C5A55]">
                    {confirmRevokeId === invite.id ? (
                      <div
                        data-testid="confirm-revoke-invite"
                        className="rounded-md border border-[#E6E2D9] bg-[#F7F5F0] p-2"
                      >
                        <p className="text-[#141414]">Revoke this guest link?</p>
                        <div className="mt-1 flex gap-2">
                          <button
                            type="button"
                            className="text-[#5C5A55]"
                            onClick={() => setConfirmRevokeId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            data-testid="confirm-revoke-guest-invite"
                            disabled={revokingId === invite.id}
                            onClick={() =>
                              void confirmRevokeInvite("guest", invite.id)
                            }
                            className="rounded-[4px] border border-red-300 bg-white px-2 py-0.5 text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Revoke
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="flex items-center justify-between gap-2">
                        <span>Guest link · {invite.role.replaceAll("_", " ")}</span>
                        <button
                          type="button"
                          data-testid="revoke-guest-invite"
                          onClick={() => setConfirmRevokeId(invite.id)}
                          className="rounded-[4px] border border-[#E6E2D9] px-2 py-0.5 text-[11px] text-red-700 hover:border-red-300 hover:bg-red-50"
                        >
                          Revoke
                        </button>
                      </span>
                    )}
                  </li>
                ))}
                {openCollaboratorInvites.map((invite) => (
                  <li key={invite.id} className="text-xs text-[#5C5A55]">
                    {confirmRevokeId === invite.id ? (
                      <div
                        data-testid="confirm-revoke-invite"
                        className="rounded-md border border-[#E6E2D9] bg-[#F7F5F0] p-2"
                      >
                        <p className="text-[#141414]">Revoke this invite?</p>
                        <div className="mt-1 flex gap-2">
                          <button
                            type="button"
                            className="text-[#5C5A55]"
                            onClick={() => setConfirmRevokeId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            data-testid="confirm-revoke-collaborator-invite"
                            disabled={revokingId === invite.id}
                            onClick={() =>
                              void confirmRevokeInvite("collaborator", invite.id)
                            }
                            className="rounded-[4px] border border-red-300 bg-white px-2 py-0.5 text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Revoke
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate">{invite.email}</span>
                        <button
                          type="button"
                          data-testid="revoke-collaborator-invite"
                          onClick={() => setConfirmRevokeId(invite.id)}
                          className="rounded-[4px] border border-[#E6E2D9] px-2 py-0.5 text-[11px] text-red-700 hover:border-red-300 hover:bg-red-50"
                        >
                          Revoke
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {workspace?.kind === "team" ? (
              <p
                className="text-xs text-[var(--muted-foreground)]"
                data-testid="team-admin-access-note"
              >
                {TEAM_ADMIN_VIEW_NOTE}
              </p>
            ) : null}
            {adminAccessRows ? (
              <div data-testid="workspace-admin-access" className="space-y-1 pt-1">
                <p className="text-xs font-medium text-[var(--foreground)]">
                  Workspace admin access
                </p>
                {adminAccessRows.length === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)]">None yet.</p>
                ) : (
                  <ul className="space-y-1">
                    {adminAccessRows.map((row) => (
                      <li
                        key={row.id}
                        data-testid="workspace-admin-access-row"
                        className="text-xs text-[var(--muted-foreground)]"
                      >
                        {row.viewerName} · {row.action === "export" ? "exported" : "viewed"} ·{" "}
                        {row.viewedOn}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </section>

          <Separator className="my-3 bg-[var(--border-subtle)]" />

          {/* GOVERNANCE */}
          <section data-rail="governance" className="rail-panel space-y-3">
            <h2 className="rail-panel-title">Governance</h2>
            <div data-testid="scrubber-panel">
              <TimelineScrubber
                events={events}
                throughSequence={replayThroughSeq}
                onScrub={(seq) => setReplayThroughSeq(seq)}
                onReturnLive={() => setReplayThroughSeq(null)}
              />
            </div>
            <div data-testid="pending-decisions" className="space-y-1.5 pt-1">
              <p className="text-xs font-medium text-[var(--foreground)]">
                Pending decisions{isReplaying ? " (as of scrub)" : ""}
              </p>
              {shownPendingDecisions.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  No open checkpoints.
                </p>
              ) : (
                <ul className="space-y-2">
                  {shownPendingDecisions.map((item) => (
                    <li
                      key={item.id}
                      data-testid={`pending-decision-${item.id}`}
                      className="rounded-[var(--radius-card)] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                    >
                      <span className="font-medium">
                        #{item.sequenceNumber} · {item.policyName}
                      </span>
                      {item.reason ? (
                        <span className="mt-0.5 block text-[var(--muted-foreground)]">
                          {item.reason}
                        </span>
                      ) : null}
                      <span className="mt-0.5 block text-[10px] text-[var(--warn)]">
                        Requires: {item.requiredRole ?? "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <Separator className="my-3 bg-[var(--border-subtle)]" />

          {/* INTELLIGENCE */}
          <section data-rail="intelligence" className="rail-panel space-y-0.5">
            <h2 className="rail-panel-title mb-2">Intelligence</h2>

            <SoftCollapse
              label="Team Memory"
              icon={Brain}
              testId="memory-panel"
              open={Boolean(openPanels["memory"])}
              onToggle={() => togglePanel("memory")}
            >
              <div className="mb-1">
                <Link
                  href="/settings/memory"
                  className="section-link text-[11px] underline-offset-2 hover:underline"
                >
                  Curation queue
                </Link>
              </div>
              {memoryFacts.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">No recalled facts yet.</p>
              ) : (
                <ul className="space-y-2">
                  {memoryFacts.map((fact) => (
                    <li
                      key={fact.id}
                      data-testid={`recalled-fact-${fact.id}`}
                      className="text-xs text-[var(--foreground)]"
                    >
                      <span className="font-medium">{fact.fact}</span>
                      <span className="mt-0.5 block text-[10px] text-[var(--muted-foreground)]">
                        {fact.scope}
                        {fact.sourceSessionId ? (
                          <>
                            {" · "}
                            <Link
                              href={`/sessions/${fact.sourceSessionId}`}
                              className="underline"
                            >
                              {fact.sourceSessionTitle?.trim() ||
                                "source session"}
                            </Link>
                            {fact.sourceEventSeq != null
                              ? ` #${fact.sourceEventSeq}`
                              : null}
                          </>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SoftCollapse>

            <SoftCollapse
              label="Delegation"
              icon={Network}
              testId="delegation-panel"
              open={Boolean(openPanels["delegation"])}
              onToggle={() => togglePanel("delegation")}
            >
              <p
                className="mb-2 text-xs text-[var(--muted-foreground)]"
                data-testid="delegation-hint"
              >
                Split a goal into tasks this session can run. While a graph is
                running, its progress stays in the session header.
              </p>
              {canGenerateHandoff &&
              (!taskGraph || taskGraph.status === "completed") ? (
                <div className="flex flex-wrap gap-2">
                  <input
                    data-testid="delegate-goal-input"
                    value={delegateGoal}
                    onChange={(e) => setDelegateGoal(e.target.value)}
                    placeholder="State a goal to delegate…"
                    className="section-ring-focus min-w-[12rem] flex-1 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    data-testid="delegate-submit"
                    disabled={delegating || !delegateGoal.trim() || isReplaying}
                    onClick={() => void onDelegate()}
                    className="btn-section rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    {delegating ? "Planning…" : "Delegate"}
                  </button>
                </div>
              ) : null}
              {taskGraph ? (
                <div className="mt-2">
                  <p className="text-sm text-[var(--foreground)]">
                    <span className="font-medium">{taskGraph.status}</span>
                    {" · "}
                    {taskGraph.goal}
                  </p>
                  <ul className="mt-2 space-y-2">
                    {taskNodes.map((node) => (
                      <li
                        key={node.id}
                        data-testid={`task-node-${node.id}`}
                        className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <span className="font-medium">{node.title}</span>
                            <span className="ml-2 text-xs text-[var(--muted-foreground)]">
                              {node.status} · {node.assignedToType}
                              {(node.dependsOn?.length ?? 0) > 0
                                ? ` · waits on ${node.dependsOn!.length}`
                                : null}
                            </span>
                          </span>
                          <span className="flex gap-2">
                            {node.childSessionId ? (
                              <Link
                                href={`/sessions/${node.childSessionId}`}
                                className="text-xs underline"
                              >
                                Open session
                              </Link>
                            ) : null}
                            {canGenerateHandoff &&
                            (node.status === "in_progress" ||
                              node.status === "pending") ? (
                              <button
                                type="button"
                                data-testid={`complete-node-${node.id}`}
                                disabled={
                                  completingNodeId === node.id || isReplaying
                                }
                                onClick={() => void onCompleteNode(node.id)}
                                className="text-xs text-[var(--muted-foreground)] underline disabled:opacity-50"
                              >
                                {completingNodeId === node.id
                                  ? "Completing…"
                                  : "Mark complete"}
                              </button>
                            ) : null}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                  No active task graph.
                </p>
              )}
            </SoftCollapse>

            <SoftCollapse
              label="Pattern Scaffold"
              icon={Workflow}
              testId="pattern-panel"
              open={Boolean(openPanels["pattern"])}
              onToggle={() => togglePanel("pattern")}
            >
              <PatternScaffoldPanel events={displayEvents} />
            </SoftCollapse>

            {showTemplatePanel ? (
              <SoftCollapse
                label="Template Context"
                icon={LayoutTemplate}
                testId="template-panel"
                open={Boolean(openPanels["template"])}
                onToggle={() => togglePanel("template")}
              >
                {showRelatedContext ? (
                  <RelatedContextPanel
                    events={displayEvents}
                    sessionId={sessionId}
                    sessionTitle={session?.title ?? null}
                    canRequestIssue={
                      Boolean(permissions?.canRaiseManualCheckpoint) &&
                      session?.status !== "completed" &&
                      !isReplaying
                    }
                    paused={sessionPaused}
                    onRequested={async () => {
                      await loadEvents(0);
                    }}
                  />
                ) : null}
                {hasOrgCustomTemplate ? (
                  <CustomTemplatePanels
                    sessionId={sessionId}
                    events={displayEvents}
                    canEdit={canWrite && !sessionPaused && !isReplaying}
                    onEventsChanged={async () => {
                      await loadEvents(0);
                    }}
                  />
                ) : activeTemplate ? (
                  <TemplateStructuredPanels
                    sessionId={sessionId}
                    templateId={activeTemplate}
                    events={displayEvents}
                    canEdit={canWrite && !sessionPaused && !isReplaying}
                    onEventsChanged={async () => {
                      await loadEvents(0);
                    }}
                  />
                ) : null}
              </SoftCollapse>
            ) : null}
          </section>
        </aside>
      </div>

      {canManageMembers && !isReplaying ? (
        <div
          className={
            inviteModalOpen
              ? "fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,20,20,0.35)] p-4 backdrop-blur-[2px]"
              : "hidden"
          }
          role="dialog"
          aria-modal={inviteModalOpen}
          aria-label="Invite people"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInviteModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(20,20,20,0.04),0_16px_40px_rgba(20,20,20,0.12)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">
                Invite to session
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setInviteModalOpen(false)}
              >
                Close
              </Button>
            </div>
            {personalWorkspace ? (
              <p
                data-testid="personal-share-note"
                className="border-b border-[var(--border)] px-4 py-3 text-xs text-[var(--muted-foreground)]"
              >
                {PERSONAL_SESSION_SHARE}
              </p>
            ) : null}
            <div className="flex gap-1 border-b border-[var(--border)] px-2 pt-2">
              {(
                [
                  ...(personalWorkspace
                    ? []
                    : ([["team", "Add member"]] as const)),
                  ["guest", "Invite outside guest (link)"],
                  ["external", "External collaborator"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={id === "team" ? "add-member-tab" : undefined}
                  onClick={() => setInviteTab(id)}
                  className={`rounded-t-md px-3 py-1.5 text-xs ${
                    inviteTab === id
                      ? "bg-[var(--surface-2)] text-[var(--foreground)]"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="px-4 py-3">
              {!personalWorkspace ? (
              <div
                data-testid="add-member-panel"
                hidden={inviteTab !== "team"}
              >
                  <label className="text-xs text-[var(--muted-foreground)]">
                    Search
                    <input
                      type="search"
                      data-testid="add-member-search"
                      value={memberQuery}
                      onChange={(e) => setMemberQuery(e.target.value)}
                      className="mt-0.5 block w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[var(--foreground)]"
                      placeholder={`Search members of ${workspace?.name ?? "this team"}`}
                      autoComplete="off"
                    />
                  </label>
                  <ul
                    data-testid="add-member-results"
                    className="mt-2 max-h-40 space-y-1 overflow-y-auto"
                  >
                    {orgMemberHits.length === 0 ? (
                      <li
                        data-testid="add-member-empty"
                        className="text-xs text-[var(--muted-foreground)]"
                      >
                        {memberQuery.trim()
                          ? "No matches in this team organization."
                          : ADD_MEMBER_EMPTY}
                      </li>
                    ) : (
                      orgMemberHits.map((hit) => (
                        <li key={hit.userId}>
                          <button
                            type="button"
                            data-testid="add-member-hit"
                            className="w-full rounded px-2 py-1 text-left text-xs hover:bg-[var(--surface-hover)]"
                            onClick={() => {
                              if (hit.email) setMemberEmail(hit.email);
                            }}
                          >
                            {hit.name?.trim() || hit.email}
                            {hit.email ? (
                              <span className="ml-1 text-[var(--muted-foreground)]">
                                {hit.email}
                              </span>
                            ) : null}
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="text-xs text-[var(--muted-foreground)]">
                      Email
                      <input
                        type="email"
                        data-testid="add-member-email"
                        value={memberEmail}
                        onChange={(e) => setMemberEmail(e.target.value)}
                        className="mt-0.5 block w-full min-w-[12rem] rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[var(--foreground)]"
                        placeholder={`Search members of ${workspace?.name ?? "this team"}`}
                        autoComplete="off"
                      />
                    </label>
                    <label className="text-xs text-[var(--muted-foreground)]">
                      Role
                      <NativeSelect
                        data-testid="add-member-role"
                        size="sm"
                        value={memberRole}
                        onChange={(e) =>
                          setMemberRole(
                            e.target.value as
                              | "owner"
                              | "pilot"
                              | "co_pilot"
                              | "reviewer"
                              | "observer"
                              | "auditor"
                          )
                        }
                        className="mt-0.5 w-[9rem]"
                        title={
                          isRole(memberRole)
                            ? ROLE_META[memberRole].whoFor
                            : undefined
                        }
                      >
                        {(
                          [
                            "owner",
                            "pilot",
                            "co_pilot",
                            "reviewer",
                            "observer",
                            "auditor",
                          ] as const
                        ).map((r) => (
                          <NativeSelectOption
                            key={r}
                            value={r}
                            title={ROLE_META[r].whoFor}
                          >
                            {ROLE_META[r].label}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </label>
                    <button
                      type="button"
                      data-testid="add-member"
                      disabled={addingMember || !memberEmail.trim()}
                      onClick={() => void onAddTeamMember()}
                      className="btn-section rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      {addingMember ? "Adding…" : "Add"}
                    </button>
                  </div>
                  {addMemberNotice ? (
                    <p
                      data-testid="add-member-notice"
                      className="mt-2 text-xs text-[var(--ok)]"
                    >
                      {addMemberNotice}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div
                data-testid="guest-invite-panel"
                hidden={inviteTab !== "guest"}
              >
                  <p
                    data-testid="guest-helper"
                    className="text-xs text-[var(--muted-foreground)]"
                  >
                    {GUEST_HELPER}
                  </p>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="text-xs text-[var(--muted-foreground)]">
                      Role
                      <NativeSelect
                        size="sm"
                        value={guestRole}
                        onChange={(e) =>
                          setGuestRole(
                            e.target.value as "observer" | "reviewer"
                          )
                        }
                        className="mt-0.5 w-[9rem]"
                      >
                        <NativeSelectOption value="observer">
                          Observer
                        </NativeSelectOption>
                        <NativeSelectOption value="reviewer">
                          Reviewer
                        </NativeSelectOption>
                      </NativeSelect>
                    </label>
                    <label className="text-xs text-[var(--muted-foreground)]">
                      Guest org (optional)
                      <input
                        value={guestOrgName}
                        onChange={(e) => setGuestOrgName(e.target.value)}
                        className="mt-0.5 block rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[var(--foreground)]"
                        placeholder="Acme Client"
                      />
                    </label>
                    <button
                      type="button"
                      data-testid="invite-guest"
                      disabled={invitingGuest}
                      onClick={() => void onInviteGuest()}
                      className="rounded-md border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-1.5 text-xs text-[var(--warn)] disabled:opacity-50"
                    >
                      {invitingGuest ? "Creating…" : "Invite outside guest (link)"}
                    </button>
                  </div>
                  {guestInviteUrl ? (
                    <p
                      data-testid="guest-invite-url"
                      className="mt-2 break-all font-mono text-xs text-[var(--warn)]"
                    >
                      {guestInviteUrl}
                    </p>
                  ) : null}
                </div>

              <div
                data-testid="collaborator-invite-panel"
                hidden={inviteTab !== "external"}
              >
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Clerk account required; session-only; does not join your org.
                    Sets session client-facing.
                  </p>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="text-xs text-[var(--muted-foreground)]">
                      Email
                      <input
                        type="email"
                        data-testid="collaborator-invite-email"
                        value={collaboratorEmail}
                        onChange={(e) => setCollaboratorEmail(e.target.value)}
                        className="mt-0.5 block w-full min-w-[12rem] rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[var(--foreground)]"
                        placeholder="freelancer@example.com"
                        autoComplete="off"
                      />
                    </label>
                    <label className="text-xs text-[var(--muted-foreground)]">
                      Role
                      <NativeSelect
                        data-testid="collaborator-invite-role"
                        size="sm"
                        value={collaboratorRole}
                        onChange={(e) =>
                          setCollaboratorRole(
                            e.target.value as
                              | "pilot"
                              | "co_pilot"
                              | "reviewer"
                              | "observer"
                          )
                        }
                        className="mt-0.5 w-[9rem]"
                      >
                        <NativeSelectOption value="pilot">
                          Pilot
                        </NativeSelectOption>
                        <NativeSelectOption value="co_pilot">
                          Co-pilot
                        </NativeSelectOption>
                        <NativeSelectOption value="reviewer">
                          Reviewer
                        </NativeSelectOption>
                        <NativeSelectOption value="observer">
                          Observer
                        </NativeSelectOption>
                      </NativeSelect>
                    </label>
                    <label className="text-xs text-[var(--muted-foreground)]">
                      External org (optional)
                      <input
                        data-testid="collaborator-invite-org"
                        value={collaboratorOrgName}
                        onChange={(e) => setCollaboratorOrgName(e.target.value)}
                        className="mt-0.5 block rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[var(--foreground)]"
                        placeholder="Partner Co"
                      />
                    </label>
                    <button
                      type="button"
                      data-testid="invite-collaborator"
                      disabled={
                        invitingCollaborator || !collaboratorEmail.trim()
                      }
                      onClick={() => void onInviteCollaborator()}
                      className="rounded-md border border-[var(--info-border)] bg-[var(--info-bg)] px-3 py-1.5 text-xs text-[var(--info)] disabled:opacity-50"
                    >
                      {invitingCollaborator ? "Creating…" : "Generate link"}
                    </button>
                  </div>
                  {collaboratorInviteUrl ? (
                    <p
                      data-testid="collaborator-invite-url"
                      className="mt-2 break-all font-mono text-xs text-[var(--info)]"
                    >
                      {collaboratorInviteUrl}
                    </p>
                  ) : null}
                </div>
            </div>
          </div>
        </div>
      ) : null}

      <RolesDrawer
        open={rolesDrawerOpen}
        onOpenChange={setRolesDrawerOpen}
        viewerRole={membership?.role}
        controlMode={control?.mode ?? null}
      />
    </main>
  );
}
