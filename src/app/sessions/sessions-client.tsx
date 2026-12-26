"use client";

import { ArrowUpRight, MessagesSquare, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { PageHeader } from "@/components/page-header";
import { useToast } from "@/components/app-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { myAccessLabel, SESSION_LIST_ACCESS_NOTE } from "@/lib/workspace-help";

type SessionAccessMeta = {
  source: "member" | "team_admin" | "team" | "guest";
  role: string;
  generalAccess: string;
  explicitMember: boolean;
  ownerName: string | null;
  lastActivity: string | null;
} | null;

type SessionRow = {
  id: string;
  title: string | null;
  status: string;
  sessionTemplate?: string | null;
  orgSessionTemplateId?: string | null;
  visibility?: string | null;
  generalAccess?: string | null;
  createdAt: string | null;
  unreadCount?: number;
  access?: SessionAccessMeta;
};

type WorkspaceMeta = {
  id: string;
  name: string;
  kind: string;
  defaultSessionVisibility: string;
} | null;

type TemplateInfo = {
  id: string;
  label: string;
  description: string;
};

type CustomTemplateInfo = {
  id: string;
  name: string;
  description: string | null;
  slug: string;
};

type ListFilter = "all" | "private" | "team" | "mine" | "unread";

type EventSearchHit = {
  eventId: string;
  sessionId: string;
  sessionTitle: string;
  author: string;
  createdAt: string;
  snippet: string;
};

function formatSearchTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function sessionInView(
  session: SessionRow,
  listTab: "shared" | "all",
  listFilter: ListFilter,
  team: boolean
) {
  const unread = (session.unreadCount ?? 0) > 0;
  if (!team) return listFilter === "unread" ? unread : true;
  if (listTab === "shared" && session.access?.source !== "member") return false;
  if (listFilter === "unread") return unread;
  const general = session.access?.generalAccess;
  if (listFilter === "private" && general !== "private") return false;
  if (listFilter === "team" && general !== "team") return false;
  if (listFilter === "mine" && session.access?.role !== "owner") return false;
  return true;
}

function activityTime(session: SessionRow) {
  const raw = session.access?.lastActivity ?? session.createdAt;
  const time = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

function listControlClass(active: boolean) {
  return active
    ? "rounded-[6px] border border-transparent bg-[#EFEBE3] px-3 py-1.5 text-sm font-medium text-[#141414]"
    : "rounded-[6px] border border-[#E6E2D9] px-3 py-1.5 text-sm text-[#5C5A55]";
}

function StatusBadge({ status }: { status: string }) {
  const isLive = status === "active";
  const isPaused = status.includes("pause");
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
      <span
        className={`session-live-dot ${
          isLive ? "" : isPaused ? "opacity-60 bg-[var(--warn)]" : "opacity-40"
        }`}
        aria-hidden
      />
      <span className="capitalize">{status.replaceAll("_", " ")}</span>
    </span>
  );
}

function MetaPill({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: "warn" | "info" | "muted" | "cream";
}) {
  const cls =
    tone === "cream"
      ? "border border-[var(--accent-cream-border)] bg-[var(--accent-cream)] text-[var(--accent-cream-fg)]"
      : "border border-[var(--border-subtle)] bg-transparent text-[var(--muted-foreground)]";
  return (
    <Badge
      variant="outline"
      className={`h-5 rounded-md px-1.5 text-[11px] font-normal normal-case tracking-normal ${cls}`}
    >
      {children}
    </Badge>
  );
}

export default function SessionsPageClient() {
  const router = useRouter();
  const { toast } = useToast();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [customTemplates, setCustomTemplates] = useState<CustomTemplateInfo[]>(
    []
  );
  const [agents, setAgents] = useState<
    Array<{ id: string; name: string; version: string; status: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** "" = generic; `builtin:<id>` or `custom:<id>` */
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [subject, setSubject] = useState("");
  const [patterns, setPatterns] = useState<
    Array<{ id: string; name: string; steps: unknown[] }>
  >([]);
  const [selectedPatternId, setSelectedPatternId] = useState<string>("");
  const [createMode, setCreateMode] = useState<"template" | "pattern">(
    "template"
  );
  const [workspace, setWorkspace] = useState<WorkspaceMeta>(null);
  const [listTab, setListTab] = useState<"shared" | "all">("all");
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [searchText, setSearchText] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<EventSearchHit[] | null>(
    null
  );
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [whoCanSee, setWhoCanSee] = useState<"private" | "team">("team");
  const teamList = workspace?.kind === "team";
  const unreadSessionCount = useMemo(
    () =>
      sessions.filter((session) =>
        sessionInView(session, listTab, "unread", teamList)
      ).length,
    [sessions, listTab, teamList]
  );
  const visibleSessions = useMemo(() => {
    const filtered = sessions.filter((session) =>
      sessionInView(session, listTab, listFilter, teamList)
    );
    if (listFilter !== "unread") return filtered;
    return [...filtered].sort((a, b) => activityTime(b) - activityTime(a));
  }, [sessions, listTab, listFilter, teamList]);

  async function onSearch(event: FormEvent) {
    event.preventDefault();
    const q = searchText.trim();
    if (!q) {
      setSearchResults(null);
      setSearchError(null);
      setSearchHasMore(false);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/sessions/search?q=${encodeURIComponent(q)}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        results?: EventSearchHit[];
        hasMore?: boolean;
        error?: string;
      } | null;
      if (!res.ok) {
        setSearchResults(null);
        setSearchHasMore(false);
        setSearchError(data?.error ?? `Search failed (${res.status})`);
        return;
      }
      setSearchResults(data?.results ?? []);
      setSearchHasMore(Boolean(data?.hasMore));
    } catch {
      setSearchResults(null);
      setSearchHasMore(false);
      setSearchError("Search failed");
    } finally {
      setSearching(false);
    }
  }

  const loadSessions = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/sessions", { cache: "no-store" });
    const data = (await res.json().catch(() => null)) as {
      sessions?: SessionRow[];
      workspace?: WorkspaceMeta;
      error?: string;
    } | null;

    if (!res.ok) {
      setError(data?.error ?? `Failed to load sessions (${res.status})`);
      setSessions([]);
      setLoading(false);
      return;
    }

    setSessions(data?.sessions ?? []);
    setWorkspace((prev) => {
      const next = data?.workspace ?? null;
      if (next?.kind === "team" && prev?.id !== next.id) {
        setWhoCanSee(
          next.defaultSessionVisibility === "private" ? "private" : "team"
        );
      }
      return next;
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSessions();
    const timer = window.setInterval(() => {
      void loadSessions();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [loadSessions]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const removed = params.get("removed");
      if (removed) {
        toast(`You were removed from ${removed}`);
        params.delete("removed");
        const qs = params.toString();
        window.history.replaceState(
          null,
          "",
          qs ? `${window.location.pathname}?${qs}` : window.location.pathname
        );
        sessionStorage.removeItem("mp_toast");
        return;
      }
      const raw = sessionStorage.getItem("mp_toast");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { message?: string };
      if (parsed.message) toast(parsed.message);
      // Keep the entry briefly so a Strict Mode remount can still show it.
      window.setTimeout(() => sessionStorage.removeItem("mp_toast"), 800);
    } catch {
      /* ignore */
    }
  }, [toast]);

  useEffect(() => {
    const onWorkspace = () => {
      setLoading(true);
      void loadSessions();
    };
    window.addEventListener("workspace-changed", onWorkspace);
    return () => window.removeEventListener("workspace-changed", onWorkspace);
  }, [loadSessions]);

  useEffect(() => {
    void (async () => {
      const [tRes, aRes, pRes] = await Promise.all([
        fetch("/api/sessions/templates"),
        fetch("/api/org/agents"),
        fetch("/api/org/patterns"),
      ]);
      const tData = (await tRes.json().catch(() => null)) as {
        builtins?: TemplateInfo[];
        templates?: TemplateInfo[];
        custom?: CustomTemplateInfo[];
      } | null;
      setTemplates(tData?.builtins ?? tData?.templates ?? []);
      setCustomTemplates(tData?.custom ?? []);
      const aData = (await aRes.json().catch(() => null)) as {
        agents?: Array<{
          agent: { id: string; name: string; version: string; status: string };
        }>;
      } | null;
      setAgents(
        (aData?.agents ?? []).map((row) => ({
          id: row.agent.id,
          name: row.agent.name,
          version: row.agent.version,
          status: row.agent.status,
        }))
      );
      const pData = (await pRes.json().catch(() => null)) as {
        patterns?: Array<{ id: string; name: string; steps: unknown[] }>;
      } | null;
      setPatterns(pData?.patterns ?? []);
    })();
  }, []);

  async function createSession(templateKey: string | null) {
    setCreating(true);
    setError(null);
    try {
      let body: Record<string, unknown> = {
        title: subject.trim() || undefined,
      };
      if (templateKey?.startsWith("builtin:")) {
        body = {
          ...body,
          session_template: templateKey.slice("builtin:".length),
        };
      } else if (templateKey?.startsWith("custom:")) {
        body = {
          ...body,
          org_session_template_id: templateKey.slice("custom:".length),
        };
      }
      if (selectedAgentId) {
        body = { ...body, agent_id: selectedAgentId };
      }
      if (workspace?.kind === "team") {
        body = { ...body, general_access: whoCanSee };
      }
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as {
        session?: SessionRow;
        error?: string;
      } | null;
      if (!res.ok || !data?.session) {
        setError(data?.error ?? `Failed to create (${res.status})`);
        setCreating(false);
        return;
      }
      setSessions((prev) => [data.session!, ...prev]);
      setPickerOpen(false);
      router.push(`/sessions/${data.session.id}`);
    } catch {
      setError("Failed to create session");
      setCreating(false);
    }
  }

  async function createFromPattern(patternId: string) {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/org/patterns/${patternId}/spin-up`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: subject.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        session?: SessionRow;
        error?: string;
      } | null;
      if (!res.ok || !data?.session) {
        setError(data?.error ?? `Failed to spin up (${res.status})`);
        setCreating(false);
        return;
      }
      setSessions((prev) => [data.session!, ...prev]);
      router.push(`/sessions/${data.session.id}`);
    } catch {
      setError("Failed to spin up from pattern");
      setCreating(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      <div className="settings-page space-y-8" data-section="sessions">
        <PageHeader
          section="sessions"
          title="Sessions"
          description="Shared AI workspaces for your team — open a session or start a new one."
          actions={
            <Button
              type="button"
              data-testid="new-session"
              onClick={() => {
                setSelectedTemplate("");
                setSelectedAgentId("");
                setSelectedPatternId("");
                setCreateMode("template");
                setSubject("");
                setPickerOpen(true);
              }}
              disabled={creating}
              size="sm"
              className="btn-section h-9 shrink-0 gap-1.5 rounded-[var(--radius)] pr-4 pl-3 text-sm font-medium"
            >
              <Plus aria-hidden className="size-4" strokeWidth={2} />
              {creating ? "Creating…" : "New Session"}
            </Button>
          }
        />

        {error ? (
          <p className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        {pickerOpen ? (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <Card
            data-testid="template-picker"
            className="gap-0 bg-[var(--surface)]"
          >
            <div className="px-6">
              <p className="text-section-label">New session</p>
              <h2 className="app-card-title mt-2">Choose a session type</h2>
              <p className="app-card-description">
                Session type ≠ Pattern. Types add structured panels; patterns
                pre-wire agent + checkpoint scaffold.
              </p>
            </div>
            <div className="settings-tabs mt-5 px-6">
              <button
                type="button"
                data-testid="create-mode-template"
                className="settings-tab"
                data-active={createMode === "template"}
                aria-pressed={createMode === "template"}
                onClick={() => setCreateMode("template")}
              >
                Session type
              </button>
              <button
                type="button"
                data-testid="create-mode-pattern"
                className="settings-tab"
                data-active={createMode === "pattern"}
                aria-pressed={createMode === "pattern"}
                onClick={() => setCreateMode("pattern")}
              >
                From pattern
              </button>
            </div>

            {createMode === "pattern" ? (
              <div className="mt-5 space-y-1.5 px-6" data-testid="pattern-picker">
                {patterns.length === 0 ? (
                  <p className="form-helper">
                    No patterns yet.{" "}
                    <Link
                      href="/settings/patterns"
                      className="text-[var(--accent-pink)] underline-offset-2 hover:underline"
                    >
                      Create one in the Pattern library
                    </Link>
                    .
                  </p>
                ) : (
                  patterns.map((p) => (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-[var(--border-subtle)] px-3 py-2.5 transition-colors hover:bg-[var(--surface-hover)]"
                    >
                      <input
                        type="radio"
                        name="pattern"
                        checked={selectedPatternId === p.id}
                        onChange={() => setSelectedPatternId(p.id)}
                        className="mt-1"
                      />
                      <span>
                        <span className="block text-sm font-medium text-[var(--foreground)]">
                          {p.name}
                        </span>
                        <span className="text-meta">
                          {(p.steps ?? []).length} step
                          {(p.steps ?? []).length === 1 ? "" : "s"}
                        </span>
                      </span>
                    </label>
                  ))
                )}
              </div>
            ) : (
              <div className="mt-6 space-y-6 px-6">
                <div className="space-y-2">
                  <p className="text-section-label">Generic</p>
                  <label className="flex cursor-pointer items-start gap-3 rounded-md border border-[var(--border-subtle)] px-3 py-2.5 transition-colors hover:bg-[var(--surface-hover)]">
                    <input
                      type="radio"
                      name="template"
                      checked={selectedTemplate === ""}
                      onChange={() => setSelectedTemplate("")}
                      className="mt-1"
                    />
                    <span>
                      <span className="block text-sm font-medium text-[var(--foreground)]">
                        Generic
                      </span>
                      <span className="text-meta">
                        Plain multiplayer chat — no extra panels.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="space-y-2">
                  <p className="text-section-label">Built-in types</p>
                  {templates.map((t) => (
                    <label
                      key={t.id}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-[var(--border-subtle)] px-3 py-2.5 transition-colors hover:bg-[var(--surface-hover)]"
                    >
                      <input
                        type="radio"
                        name="template"
                        checked={selectedTemplate === `builtin:${t.id}`}
                        onChange={() => setSelectedTemplate(`builtin:${t.id}`)}
                        className="mt-1"
                      />
                      <span>
                        <span className="block text-sm font-medium text-[var(--foreground)]">
                          {t.label}
                        </span>
                        <span className="text-meta">{t.description}</span>
                      </span>
                    </label>
                  ))}
                </div>

                <div className="space-y-2" data-testid="org-custom-templates">
                  <p className="text-section-label">Org custom types</p>
                  {customTemplates.length === 0 ? (
                    <p className="form-helper">
                      None yet.{" "}
                      <Link
                        href="/settings/session-types"
                        className="text-[var(--accent-pink)] underline-offset-2 hover:underline"
                      >
                        Define session types
                      </Link>
                      .
                    </p>
                  ) : (
                    customTemplates.map((t) => (
                      <label
                        key={t.id}
                        className="flex cursor-pointer items-start gap-3 rounded-md border border-[var(--border-subtle)] px-3 py-2.5 transition-colors hover:bg-[var(--surface-hover)]"
                      >
                        <input
                          type="radio"
                          name="template"
                          checked={selectedTemplate === `custom:${t.id}`}
                          onChange={() =>
                            setSelectedTemplate(`custom:${t.id}`)
                          }
                          className="mt-1"
                        />
                        <span>
                          <span className="block text-sm font-medium text-[var(--foreground)]">
                            {t.name}
                          </span>
                          <span className="text-meta">
                            {t.description?.trim() || t.slug}
                          </span>
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            )}
            <div className="mx-6 mt-6 border-t border-[var(--border-subtle)]" />
            <label className="mt-6 block space-y-2 px-6" data-testid="creating-in">
              <span className="form-label">
                Creating in: {workspace?.name ?? "this workspace"}
              </span>
            </label>
            {workspace?.kind === "team" ? (
              <div className="mt-4 space-y-2 px-6" data-testid="who-can-see">
                <span className="form-label">Who can see it</span>
                <Select
                  value={whoCanSee}
                  onValueChange={(value) =>
                    setWhoCanSee(value === "private" ? "private" : "team")
                  }
                >
                  <SelectTrigger data-testid="who-can-see-select">
                    <SelectValue>
                      {whoCanSee === "team"
                        ? `Everyone in ${workspace.name}`
                        : "Only people invited"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="team">Everyone in {workspace.name}</SelectItem>
                    <SelectItem value="private">Only people invited</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <label className="mt-6 block space-y-2 px-6">
              <span className="form-label">Subject / description</span>
              <input
                data-testid="session-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={
                  createMode === "pattern"
                    ? "Optional session title"
                    : selectedTemplate
                      ? "e.g. checkout latency spike — matches GitHub issues/PRs"
                      : "Optional title"
                }
                className="section-ring-focus h-10 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--text-tertiary)]"
              />
            </label>
            {createMode === "template" ? (
              <label className="mt-5 block space-y-2 px-6">
                <span className="form-label">Agent (optional)</span>
                <NativeSelect
                  data-testid="agent-picker"
                  value={selectedAgentId}
                  onChange={(e) => setSelectedAgentId(e.target.value)}
                  size="default"
                >
                  <NativeSelectOption value="">
                    None — no agent_runs tracking
                  </NativeSelectOption>
                  {agents.map((a) => (
                    <NativeSelectOption key={a.id} value={a.id}>
                      {a.name} v{a.version}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {agents.length === 0 ? (
                  <span className="form-helper block">
                    Register agents under{" "}
                    <Link
                      href="/settings/agents"
                      className="text-[var(--accent-pink)] underline-offset-2 hover:underline"
                    >
                      Agent Fleet
                    </Link>
                    .
                  </span>
                ) : null}
              </label>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-2 px-6">
              <Button
                type="button"
                data-testid="create-session-confirm"
                disabled={
                  creating || (createMode === "pattern" && !selectedPatternId)
                }
                onClick={() => {
                  if (createMode === "pattern") {
                    void createFromPattern(selectedPatternId);
                  } else {
                    void createSession(selectedTemplate || null);
                  }
                }}
                size="sm"
                className="btn-section h-9 px-4 text-sm font-medium"
              >
                Create
              </Button>
              <Button
                type="button"
                disabled={creating}
                variant="outline"
                size="sm"
                onClick={() => setPickerOpen(false)}
                className="h-9 border-[var(--border)] px-4"
              >
                Cancel
              </Button>
            </div>
          </Card>
          <aside className="app-card bg-transparent">
            <p className="text-section-label">How sessions start</p>
            <dl className="mt-4 space-y-4 text-sm">
              <div>
                <dt className="font-medium text-[var(--foreground)]">
                  Session type
                </dt>
                <dd className="mt-1 leading-relaxed text-[var(--muted-foreground)]">
                  Adds structured panels to the session.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-[var(--foreground)]">
                  Pattern
                </dt>
                <dd className="mt-1 leading-relaxed text-[var(--muted-foreground)]">
                  Pre-wires an agent and checkpoint scaffold.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-[var(--foreground)]">
                  Generic
                </dt>
                <dd className="mt-1 leading-relaxed text-[var(--muted-foreground)]">
                  Plain multiplayer chat — no extra panels.
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4 text-sm">
              <Link
                href="/settings/session-types"
                className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:text-[var(--accent-hover)]"
              >
                Manage session types
                <ArrowUpRight aria-hidden className="size-3.5" />
              </Link>
              <Link
                href="/settings/patterns"
                className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:text-[var(--accent-hover)]"
              >
                Pattern library
                <ArrowUpRight aria-hidden className="size-3.5" />
              </Link>
            </div>
          </aside>
          </div>
        ) : null}

        {!loading &&
        (workspace?.kind === "team" || workspace?.kind === "personal") ? (
          <div className="space-y-3">
            <form onSubmit={onSearch} className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-[16rem] flex-1">
                <span className="sr-only">Search messages</span>
                <Search
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#5C5A55]"
                />
                <input
                  data-testid="event-search"
                  maxLength={200}
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Search messages"
                  className="h-10 w-full rounded-[6px] border border-[#E6E2D9] bg-white pr-3 pl-9 text-sm text-[#141414] outline-none placeholder:text-[#8A8780]"
                />
              </label>
              <button
                type="submit"
                data-testid="event-search-submit"
                disabled={searching}
                className="rounded-[6px] border border-transparent bg-[#EFEBE3] px-3 py-1.5 text-sm font-medium text-[#141414] disabled:opacity-60"
              >
                {searching ? "Searching…" : "Search"}
              </button>
            </form>
            {searchError ? (
              <p className="text-sm text-[#B42318]" data-testid="event-search-error">
                {searchError}
              </p>
            ) : null}
            {searchResults ? (
              searchResults.length === 0 ? (
                <p className="text-sm text-[#5C5A55]" data-testid="event-search-empty">
                  No matching events.
                </p>
              ) : (
                <>
                {searchHasMore ? (
                  <p className="text-sm text-[#5C5A55]" data-testid="event-search-more">
                    Showing the first {searchResults.length} matches. Add a word or a
                    filter to narrow the search.
                  </p>
                ) : null}
                <ul className="space-y-2" data-testid="event-search-results">
                  {searchResults.map((hit) => (
                    <li key={hit.eventId}>
                      <Link
                        href={`/sessions/${hit.sessionId}`}
                        data-testid="event-search-row"
                        className="app-card block px-4 py-3"
                      >
                        <span className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-sm font-medium text-[#141414]">
                            {hit.sessionTitle}
                          </span>
                          <span
                            className="text-xs text-[#5C5A55]"
                            data-testid="event-search-time"
                          >
                            {formatSearchTime(hit.createdAt)}
                          </span>
                        </span>
                        <span
                          className="mt-1 block text-xs text-[#5C5A55]"
                          data-testid="event-search-author"
                        >
                          {hit.author}
                        </span>
                        <span
                          className="mt-1 block text-sm text-[#141414]"
                          data-testid="event-search-snippet"
                        >
                          {hit.snippet}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                </>
              )
            ) : null}
            {workspace.kind === "team" ? (
              <>
                <p className="text-sm text-[#5C5A55]" data-testid="session-access-note">
                  {SESSION_LIST_ACCESS_NOTE}
                </p>
                <div className="flex flex-wrap gap-2" data-testid="session-list-tabs">
                  <button
                    type="button"
                    data-testid="tab-shared-with-me"
                    className={listControlClass(listTab === "shared")}
                    data-active={listTab === "shared"}
                    aria-pressed={listTab === "shared"}
                    onClick={() => setListTab("shared")}
                  >
                    Shared with me
                  </button>
                  <button
                    type="button"
                    data-testid="tab-all-team-sessions"
                    className={listControlClass(listTab === "all")}
                    data-active={listTab === "all"}
                    aria-pressed={listTab === "all"}
                    onClick={() => setListTab("all")}
                  >
                    All team sessions
                  </button>
                </div>
              </>
            ) : null}
            <div className="flex flex-wrap gap-2" data-testid="session-list-filters">
              {workspace.kind === "team"
                ? (
                    [
                      ["all", "All"],
                      ["private", "Private"],
                      ["team", "Team"],
                      ["mine", "Mine"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      data-testid={`filter-${id}`}
                      className={listControlClass(listFilter === id)}
                      data-active={listFilter === id}
                      aria-pressed={listFilter === id}
                      onClick={() => setListFilter(id)}
                    >
                      {label}
                    </button>
                  ))
                : null}
              <button
                type="button"
                data-testid="filter-unread"
                className={listControlClass(listFilter === "unread")}
                data-active={listFilter === "unread"}
                aria-pressed={listFilter === "unread"}
                onClick={() => setListFilter("unread")}
              >
                Unread {unreadSessionCount}
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
            data-testid="sessions-loading"
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[148px] animate-pulse rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)]"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="app-card border-dashed border-[var(--border)] px-6 py-16 text-center">
            <span className="mx-auto flex size-11 items-center justify-center rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--background)] text-[var(--accent)]">
              <MessagesSquare aria-hidden className="size-5" strokeWidth={1.75} />
            </span>
            <p className="mt-5 text-[1.375rem] font-semibold tracking-[-0.02em] text-[var(--foreground)]">
              No sessions <span className="app-accent">yet</span>
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--muted-foreground)]">
              Create a shared workspace to collaborate with teammates and
              agents in one timeline.
            </p>
            <Button
              type="button"
              className="btn-section mt-6 h-9 gap-1.5 pr-4 pl-3 text-sm font-medium"
              onClick={() => setPickerOpen(true)}
            >
              <Plus aria-hidden className="size-4" strokeWidth={2} />
              New Session
            </Button>
          </div>
        ) : (
          <section className="space-y-4">
          <div className="app-section-head">
            <h2 className="text-section-label">
              {workspace?.kind === "personal" ? "Your sessions" : "Sessions"}
            </h2>
            <span className="text-xs text-[var(--text-tertiary)] tabular-nums">
              {visibleSessions.length}{" "}
              {visibleSessions.length === 1 ? "session" : "sessions"}
            </span>
          </div>
          {visibleSessions.length === 0 ? (
            <div
              className="app-card border-dashed border-[var(--border)] px-6 py-16 text-center"
              data-testid="sessions-filter-empty"
            >
              <p className="text-sm text-[#5C5A55]">
                {listFilter === "unread"
                  ? "No unread sessions."
                  : "No sessions in this view"}
              </p>
            </div>
          ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleSessions.map((session) => (
              <li key={session.id} data-testid="session-row">
                <Link
                  href={`/sessions/${session.id}`}
                  className="group block h-full rounded-[var(--radius-card)]"
                >
                  <article className="app-card app-card-interactive flex h-full flex-col p-5">
                    <p className="line-clamp-2 text-[15px] font-semibold tracking-[-0.012em] text-[var(--foreground)]">
                      {session.title?.trim() || "Untitled session"}
                    </p>
                    <div className="mt-3 mb-5 flex flex-wrap items-center gap-2">
                      <span data-testid="session-access-icon">
                        {session.access?.generalAccess === "team"
                          ? "👥"
                          : "🔒"}
                      </span>
                      <StatusBadge status={session.status} />
                      {session.access?.source !== "guest" &&
                      session.unreadCount &&
                      session.unreadCount > 0 ? (
                        <span
                          data-testid="unread-count"
                          className="rounded-[4px] border border-[#E6E2D9] bg-[#F7F5F0] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[#141414]"
                        >
                          {session.unreadCount}
                        </span>
                      ) : null}
                      <MetaPill tone="muted">
                        <span data-testid="my-access">
                          {myAccessLabel(session.access?.source, session.access?.role)}
                        </span>
                      </MetaPill>
                      {session.access?.ownerName ? (
                        <span className="text-xs text-[#5C5A55]" data-testid="session-owner">
                          {session.access.ownerName}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3.5">
                      <p className="text-xs text-[var(--text-tertiary)] tabular-nums" data-testid="last-activity">
                        {session.access?.lastActivity
                          ? new Date(session.access.lastActivity).toLocaleString()
                          : session.createdAt
                            ? new Date(session.createdAt).toLocaleString()
                            : "—"}
                      </p>
                      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors group-hover:text-[var(--accent)]">
                        Open
                        <ArrowUpRight aria-hidden className="size-3.5" />
                      </span>
                    </div>
                  </article>
                </Link>
              </li>
            ))}
          </ul>
          )}
          </section>
        )}
      </div>
    </div>
  );
}
