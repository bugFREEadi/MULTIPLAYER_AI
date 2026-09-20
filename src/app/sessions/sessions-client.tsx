"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

type SessionRow = {
  id: string;
  title: string | null;
  status: string;
  sessionTemplate?: string | null;
  orgSessionTemplateId?: string | null;
  visibility?: string | null;
  createdAt: string | null;
};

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

  const loadSessions = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/sessions");
    const data = (await res.json().catch(() => null)) as {
      sessions?: SessionRow[];
      error?: string;
    } | null;

    if (!res.ok) {
      setError(data?.error ?? `Failed to load sessions (${res.status})`);
      setSessions([]);
      setLoading(false);
      return;
    }

    setSessions(data?.sessions ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSessions();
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
      <div className="settings-page space-y-6" data-section="sessions">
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
              className="btn-section h-9 shrink-0 rounded-md px-4 text-sm font-medium"
            >
              {creating ? "Creating…" : "New Session"}
            </Button>
          }
        />

        {error ? (
          <p className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        {pickerOpen ? (
          <Card
            data-testid="template-picker"
            className="gap-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] py-5 ring-0"
          >
            <div className="space-y-1 px-5">
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                Choose a session type
              </h2>
              <p className="text-sm text-[var(--muted-foreground)]">
                Session type ≠ Pattern. Types add structured panels; patterns
                pre-wire agent + checkpoint scaffold.
              </p>
            </div>
            <div className="settings-tabs mt-4 px-5">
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
              <div className="mt-4 space-y-1 px-5" data-testid="pattern-picker">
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
              <div className="mt-4 space-y-4 px-5">
                <div className="space-y-1">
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

                <div className="space-y-1">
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

                <div className="space-y-1" data-testid="org-custom-templates">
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
            <label className="mt-5 block space-y-2 px-5">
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
                className="section-ring-focus h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--background)] px-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--text-tertiary)]"
              />
            </label>
            {createMode === "template" ? (
              <label className="mt-4 block space-y-2 px-5">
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
            <div className="mt-5 flex flex-wrap gap-2 px-5">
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
                className="h-9 border-[var(--border-subtle)] px-4"
              >
                Cancel
              </Button>
            </div>
          </Card>
        ) : null}

        {loading ? (
          <div
            className="grid gap-3 sm:grid-cols-2"
            data-testid="sessions-loading"
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-[108px] animate-pulse rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)]"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-6 py-12 text-center">
            <p className="text-base font-semibold text-[var(--foreground)]">
              No sessions yet
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted-foreground)]">
              Create a shared workspace to collaborate with teammates and
              agents in one timeline.
            </p>
            <Button
              type="button"
              className="btn-section mt-5 h-9 px-4 text-sm font-medium"
              onClick={() => setPickerOpen(true)}
            >
              New Session
            </Button>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {sessions.map((session) => (
              <li key={session.id}>
                <Link
                  href={`/sessions/${session.id}`}
                  className="group block h-full"
                >
                  <article className="flex h-full flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3.5 transition-colors hover:bg-[var(--surface-hover)]">
                    <p className="line-clamp-2 text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                      {session.title?.trim() || "Untitled session"}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <StatusBadge status={session.status} />
                      <MetaPill
                        tone={
                          session.visibility === "client_facing"
                            ? "cream"
                            : "muted"
                        }
                      >
                        {session.visibility === "client_facing"
                          ? "Client-facing"
                          : "Internal"}
                      </MetaPill>
                      <MetaPill tone="info">
                        {session.orgSessionTemplateId
                          ? "Custom type"
                          : session.sessionTemplate
                            ? session.sessionTemplate.replaceAll("_", " ")
                            : "Generic"}
                      </MetaPill>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                      <p className="text-[11px] text-[var(--text-tertiary)]">
                        {session.createdAt
                          ? new Date(session.createdAt).toLocaleString()
                          : "—"}
                      </p>
                      <span className="text-[11px] font-medium text-[var(--muted-foreground)] opacity-0 transition-opacity group-hover:opacity-100">
                        Open →
                      </span>
                    </div>
                  </article>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
