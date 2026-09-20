"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Status,
  StatusIndicator,
  StatusLabel,
} from "@/components/ui/status";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type PublicTool = {
  id: string;
  toolName: string;
  status: string;
  permission: "allowed" | "restricted" | "requires_checkpoint";
  agentPermissions?: Array<{
    agentId: string;
    permission: "allowed" | "restricted" | "requires_checkpoint";
  }>;
  connected: boolean;
  accountLogin: string | null;
};

type Available = {
  toolName: string;
  oauthConfigured: boolean;
};

const PERMISSIONS = [
  {
    value: "allowed" as const,
    label: "Allowed",
    hint: "Agents may invoke this tool freely.",
  },
  {
    value: "restricted" as const,
    label: "Restricted",
    hint: "Invocation is limited by org policy.",
  },
  {
    value: "requires_checkpoint" as const,
    label: "Requires checkpoint",
    hint: "A human must approve before the tool runs.",
  },
];

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn("size-6 fill-current", className)}
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.385-1.335-1.688-1.335-1.688-1.09-.745.083-.729.083-.729 1.205.084 1.84 1.236 1.84 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.418-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export default function ToolsClient() {
  const [tools, setTools] = useState<PublicTool[]>([]);
  const [available, setAvailable] = useState<Available[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/org/tools");
    const data = (await res.json().catch(() => null)) as {
      tools?: PublicTool[];
      available?: Available[];
      error?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error ?? `Failed to load (${res.status})`);
      setLoading(false);
      return;
    }
    setTools(data?.tools ?? []);
    setAvailable(data?.available ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("connected");
    const login = params.get("login");
    const err = params.get("error");
    if (connected && login) {
      setBanner(`Connected ${connected} as @${login}`);
    } else if (err) {
      setError(err);
    }
  }, []);

  async function ensureGithub() {
    setBusyId("ensure-github");
    setError(null);
    try {
      const res = await fetch("/api/org/tools", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tool_name: "github" }),
      });
      const data = (await res.json().catch(() => null)) as {
        tools?: PublicTool[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Failed (${res.status})`);
      }
      setTools(data?.tools ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusyId(null);
    }
  }

  async function setPermission(
    tool: PublicTool,
    permission: PublicTool["permission"]
  ) {
    setBusyId(tool.id);
    setError(null);
    try {
      const res = await fetch(`/api/org/tools/${tool.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ permission }),
      });
      const data = (await res.json().catch(() => null)) as {
        tools?: PublicTool[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Failed (${res.status})`);
      }
      setTools(data?.tools ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusyId(null);
    }
  }

  async function disconnect(tool: PublicTool) {
    setBusyId(tool.id);
    setError(null);
    try {
      const res = await fetch(`/api/org/tools/${tool.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => null)) as {
        tools?: PublicTool[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Failed (${res.status})`);
      }
      setTools(data?.tools ?? []);
      setBanner("GitHub disconnected");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusyId(null);
    }
  }

  const github = tools.find((t) => t.toolName === "github");
  const githubAvailable = available.find((a) => a.toolName === "github");
  const oauthReady = Boolean(githubAvailable?.oauthConfigured);
  const isConnected = Boolean(github?.connected);

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="tools">
        <PageHeader
          section="tools"
          title="Tool Mesh"
          description="Connect organization tools and control how agents may invoke them. GitHub is available today; additional connectors will land here as they ship."
        />

        {banner ? (
          <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-base text-[var(--foreground)]">
            {banner}
          </p>
        ) : null}
        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Connectors</p>
              <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                Integrations
              </h2>
              <p className="form-helper mt-1">
                Enable a connector, then set invocation permissions for the org.
              </p>
            </div>
            {!loading ? (
              <Badge
                variant="secondary"
                className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
              >
                {tools.length} configured
              </Badge>
            ) : null}
          </div>

          {loading ? (
            <p className="card-prose">Loading…</p>
          ) : (
            <div
              data-testid="tool-mesh-panel"
              className="grid grid-cols-1 gap-4 lg:grid-cols-2"
            >
              <Card className="settings-card gap-0 py-0 section-card-hover transition-colors lg:col-span-2">
                <CardHeader className="space-y-0 px-0 pb-0 pt-0">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-4">
                      <div
                        aria-hidden
                        className="section-icon-well flex size-12 shrink-0 items-center justify-center rounded-xl border text-[var(--section-accent-fg)]"
                      >
                        <GitHubMark />
                      </div>
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-xl font-semibold text-[var(--foreground)]">
                            GitHub
                          </CardTitle>
                          {isConnected ? (
                            <Status variant="live">
                              <StatusIndicator pulse />
                              <StatusLabel className="normal-case">
                                Connected
                              </StatusLabel>
                            </Status>
                          ) : (
                            <Status variant="default">
                              <StatusIndicator />
                              <StatusLabel className="normal-case">
                                Not connected
                              </StatusLabel>
                            </Status>
                          )}
                          <Tooltip>
                            <TooltipTrigger
                              type="button"
                              className="inline-flex rounded-full border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--section-accent)]"
                            >
                              <Badge
                                variant="outline"
                                className={cn(
                                  "pointer-events-none cursor-default rounded-full border px-2.5 py-0.5 text-xs font-medium",
                                  oauthReady
                                    ? "badge-section"
                                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted-foreground)]"
                                )}
                              >
                                {oauthReady
                                  ? "OAuth configured"
                                  : "OAuth not configured"}
                              </Badge>
                            </TooltipTrigger>
                            <TooltipContent
                              side="top"
                              className="max-w-xs border border-[var(--border)] bg-[var(--surface-2)] text-[var(--foreground)] shadow-md"
                            >
                              {oauthReady
                                ? "GitHub OAuth credentials are set. You can connect an account when the tool is added."
                                : "Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to enable Connect."}
                            </TooltipContent>
                          </Tooltip>
                        </div>
                        <CardDescription className="card-prose">
                          {isConnected
                            ? `Connected as @${github?.accountLogin ?? "unknown"}. Agents can use repository context when permissions allow.`
                            : "Add the GitHub tool to configure permissions, then connect with OAuth when credentials are ready. Mock gating works before Connect."}
                        </CardDescription>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                      {!github ? (
                        <Button
                          type="button"
                          size="lg"
                          disabled={busyId === "ensure-github"}
                          onClick={() => void ensureGithub()}
                          className="h-10 btn-section px-5 text-sm font-semibold"
                        >
                          {busyId === "ensure-github"
                            ? "Adding…"
                            : "Add GitHub tool"}
                        </Button>
                      ) : null}
                      {github && !github.connected && oauthReady ? (
                        <a
                          href="/api/org/tools/github/connect"
                          className={cn(
                            buttonVariants({ size: "lg" }),
                            "btn-section h-10 px-5 text-sm font-semibold"
                          )}
                        >
                          Connect GitHub
                        </a>
                      ) : null}
                      {github?.connected ? (
                        <Button
                          type="button"
                          variant="destructive"
                          size="lg"
                          disabled={busyId === github.id}
                          onClick={() => void disconnect(github)}
                          className="h-10 px-5 text-sm font-semibold"
                        >
                          {busyId === github.id ? "Disconnecting…" : "Disconnect"}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="px-0 pb-0 pt-6">
                  {github ? (
                    <>
                      <Separator className="bg-[var(--border)]" />
                      <div className="space-y-3 pt-6">
                        <div>
                          <p className="text-section-label">Permission</p>
                          <p className="form-helper mt-1">
                            Controls how agents may invoke GitHub in sessions.
                          </p>
                        </div>
                        <div className="settings-tabs" role="group" aria-label="GitHub permission">
                          {PERMISSIONS.map((perm) => (
                            <button
                              key={perm.value}
                              type="button"
                              data-testid={`permission-${perm.value}`}
                              data-active={
                                github.permission === perm.value
                                  ? "true"
                                  : undefined
                              }
                              aria-pressed={github.permission === perm.value}
                              disabled={busyId === github.id}
                              title={perm.hint}
                              onClick={() =>
                                void setPermission(github, perm.value)
                              }
                              className="settings-tab text-sm disabled:opacity-50"
                            >
                              {perm.label}
                            </button>
                          ))}
                        </div>
                        <p className="form-helper">
                          Mock tool calls use{" "}
                          <code className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
                            [mock_tool:github]
                          </code>{" "}
                          in a message to exercise this gate.
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)]/40 px-4 py-6 text-center">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        Tool not added yet
                      </p>
                      <p className="card-prose mx-auto mt-1 max-w-md">
                        Add the GitHub tool to configure permissions. This works
                        before OAuth for mock gating tests.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </section>

        <p className="card-prose max-w-2xl">
          Future connectors such as Notion, Linear, and Slack will appear in this
          grid. Only GitHub is available in this release.
        </p>
      </div>
    </main>
  );
}
