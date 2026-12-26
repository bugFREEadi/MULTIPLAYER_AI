"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, KeyRound, Plug, Plus, Unplug } from "lucide-react";
import {
  ConnectorCard,
  ConnectorSection,
  ConnectorStatus,
} from "@/components/connector-card";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  ConnectorPanel,
  PERMISSIONS,
  PRIMARY_BUTTON,
  type Available,
  type PublicTool,
} from "./connector-panel";

const TOOL_LABELS: Record<string, string> = {
  github: "GitHub",
  linear: "Linear",
  slack: "Slack",
  notion: "Notion",
};

function LinearMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={cn("size-6 fill-current", className)}>
      <path d="M1.2 61.6a50 50 0 0 0 37.2 37.2L1.2 61.6Zm-1.1-13.4 51.7 51.7a50 50 0 0 0 11.4-2.2L2.3 36.8a50 50 0 0 0-2.2 11.4Zm5.4-21.3 67.6 67.6a50 50 0 0 0 8.3-5.3L10.8 18.6a50 50 0 0 0-5.3 8.3Zm11-15.1a50 50 0 0 1 70.7 70.7L16.5 11.8Z" />
    </svg>
  );
}

function SlackMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-6 fill-current", className)}>
      <path d="M5.04 15.16a2.52 2.52 0 1 1-2.52-2.52h2.52v2.52Zm1.27 0a2.52 2.52 0 0 1 5.04 0v6.32a2.52 2.52 0 0 1-5.04 0v-6.32ZM8.83 5.04a2.52 2.52 0 1 1 2.52-2.52v2.52H8.83Zm0 1.27a2.52 2.52 0 0 1 0 5.04H2.52a2.52 2.52 0 0 1 0-5.04h6.31Zm10.13 2.52a2.52 2.52 0 1 1 2.52 2.52h-2.52V8.83Zm-1.27 0a2.52 2.52 0 0 1-5.04 0V2.52a2.52 2.52 0 0 1 5.04 0v6.31Zm-2.52 10.13a2.52 2.52 0 1 1-2.52 2.52v-2.52h2.52Zm0-1.27a2.52 2.52 0 0 1 0-5.04h6.31a2.52 2.52 0 0 1 0 5.04h-6.31Z" />
    </svg>
  );
}

function NotionMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-6 fill-current", className)}>
      <path d="M4.46 3.1c.7.57 1 .53 2.33.44l12.7-.76c.27 0 .05-.27-.04-.31l-2.1-1.53c-.41-.31-.95-.67-1.98-.58L3.03 1.26c-.45.04-.54.27-.36.44l1.79 1.4ZM5.2 6v13.4c0 .72.36 .99 1.17.95l13.95-.81c.81-.04.9-.54.9-1.12V5.1c0-.58-.22-.9-.72-.85L5.92 5.1c-.54.05-.72.32-.72.9Zm13.78.72c.09.4 0 .81-.4.86l-.68.13v9.9c-.58.31-1.12.49-1.57.49-.72 0-.9-.22-1.44-.9l-4.4-6.92v6.7l1.4.31s0 .81-1.12.81l-3.1.18c-.1-.18 0-.63.31-.72l.81-.22V8.5l-1.12-.09c-.09-.4.13-.99.76-1.03l3.33-.22 4.58 7.02V8.01l-1.17-.13c-.09-.5.27-.86.72-.9l3.1-.26Z" />
    </svg>
  );
}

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

export default function ToolsClient({
  mockAiEnabled = false,
}: {
  mockAiEnabled?: boolean;
}) {
  const [tools, setTools] = useState<PublicTool[]>([]);
  const [available, setAvailable] = useState<Available[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/org/tools");
    const data = (await res.json().catch(() => null)) as {
      tools?: PublicTool[];
      available?: Available[];
      canManage?: boolean;
      error?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error ?? `Couldn't load tools (error ${res.status}).`);
      setLoading(false);
      return;
    }
    setTools(data?.tools ?? []);
    setAvailable(data?.available ?? []);
    setCanManage(Boolean(data?.canManage));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const onWs = () => void load();
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("connected");
    const login = params.get("login");
    const err = params.get("error");
    if (connected && login) {
      setBanner(
        connected === "github"
          ? `Connected ${TOOL_LABELS[connected]} as @${login}`
          : `Connected ${TOOL_LABELS[connected] ?? connected} to ${login}`
      );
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
        throw new Error(
          data?.error ?? `Couldn't add GitHub (error ${res.status}).`
        );
      }
      setTools(data?.tools ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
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
        throw new Error(
          data?.error ?? `Couldn't update permission (error ${res.status}).`
        );
      }
      setTools(data?.tools ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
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
        throw new Error(
          data?.error ?? `Couldn't disconnect GitHub (error ${res.status}).`
        );
      }
      setTools(data?.tools ?? []);
      setBanner("GitHub disconnected");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  }

  /** Shared request path for the connector panels. */
  async function connectorRequest(
    busyKey: string,
    url: string,
    init: RequestInit,
    successBanner?: string
  ) {
    setBusyId(busyKey);
    setError(null);
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "content-type": "application/json", ...(init.headers ?? {}) },
      });
      const data = (await res.json().catch(() => null)) as {
        tools?: PublicTool[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Request failed (error ${res.status}).`);
      }
      if (data?.tools) setTools(data.tools);
      if (successBanner) setBanner(successBanner);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  }

  function panelFor(name: "linear" | "slack" | "notion", logo: ReactNode) {
    const tool = tools.find((t) => t.toolName === name);
    const label = TOOL_LABELS[name];
    return (
      <ConnectorPanel
        key={name}
        name={name}
        logo={logo}
        tool={tool}
        available={available.find((a) => a.toolName === name)}
        mockAiEnabled={mockAiEnabled}
        canManage={canManage}
        busy={busyId === name || (tool ? busyId === tool.id : false)}
        onAdd={() =>
          connectorRequest(name, "/api/org/tools", {
            method: "POST",
            body: JSON.stringify({ tool_name: name }),
          })
        }
        onPermission={(permission) =>
          tool
            ? connectorRequest(tool.id, `/api/org/tools/${tool.id}`, {
                method: "PATCH",
                body: JSON.stringify({ permission }),
              })
            : Promise.resolve()
        }
        onConnection={(body) =>
          tool
            ? connectorRequest(
                tool.id,
                `/api/org/tools/${tool.id}/connection`,
                { method: "POST", body: JSON.stringify(body) },
                `${label} connected`
              )
            : Promise.resolve()
        }
        onSettings={(settings) =>
          tool
            ? connectorRequest(tool.id, `/api/org/tools/${tool.id}`, {
                method: "PATCH",
                body: JSON.stringify({ settings }),
              })
            : Promise.resolve()
        }
        onDisconnect={() =>
          tool
            ? connectorRequest(
                tool.id,
                `/api/org/tools/${tool.id}`,
                { method: "DELETE" },
                `${label} disconnected`
              )
            : Promise.resolve()
        }
        onRevoke={() =>
          tool
            ? connectorRequest(
                tool.id,
                `/api/org/tools/${tool.id}/revoke`,
                { method: "POST" },
                `${label} access revoked`
              )
            : Promise.resolve()
        }
        onTest={() =>
          tool
            ? connectorRequest(
                tool.id,
                `/api/org/tools/${tool.id}/test`,
                { method: "POST" },
                "Test message sent"
              )
            : Promise.resolve()
        }
      />
    );
  }

  const github = tools.find((t) => t.toolName === "github");
  const githubAvailable = available.find((a) => a.toolName === "github");
  const oauthReady = Boolean(githubAvailable?.oauthConfigured);
  const isConnected = Boolean(github?.connected);
  const activePermission = PERMISSIONS.find(
    (p) => p.value === github?.permission
  );

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="tools">
        <PageHeader
          section="tools"
          title="Tool Mesh"
          description="Connect your organization's tools and control how agents may use them in sessions."
        />

        {banner ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--foreground)]">
            {banner}
          </p>
        ) : null}
        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Connectors</p>
              <h2 className="app-card-title mt-1.5">Integrations</h2>
              <p className="app-card-description">
                Add a connector, then choose how agents may use it.
              </p>
            </div>
            {!loading ? (
              <span className="meta-pill">{tools.length} configured</span>
            ) : null}
          </div>

          {loading ? (
            <div className="app-card h-48 animate-pulse" aria-busy="true" />
          ) : (
            <div
              data-testid="tool-mesh-panel"
              className="grid grid-cols-1 gap-4"
            >
              <ConnectorCard
                data-testid="connector-github"
                logo={<GitHubMark />}
                name="GitHub"
                badges={
                  <>
                    <ConnectorStatus connected={isConnected} />
                    <Tooltip>
                      <TooltipTrigger
                        type="button"
                        className={cn(
                          "meta-pill cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
                          oauthReady
                            ? "text-[var(--muted-foreground)]"
                            : "border-dashed text-[var(--text-tertiary)]"
                        )}
                      >
                        <KeyRound className="size-3" aria-hidden />
                        {oauthReady ? "OAuth configured" : "OAuth not configured"}
                      </TooltipTrigger>
                      <TooltipContent
                        side="top"
                        className="max-w-xs border border-[var(--border)] bg-[var(--surface-2)] text-[var(--foreground)] shadow-md"
                      >
                        {oauthReady
                          ? "GitHub OAuth credentials are set, so an account can be connected once the tool is added."
                          : "Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to the server environment to enable Connect."}
                      </TooltipContent>
                    </Tooltip>
                  </>
                }
                description={
                  isConnected ? (
                    <>
                      Connected as{" "}
                      <span className="font-medium text-[var(--foreground)]">
                        @{github?.accountLogin ?? "unknown"}
                      </span>
                      . Agents can use repository context when permissions
                      allow.
                    </>
                  ) : (
                    "Add the GitHub tool to set how agents may use it, then connect an account once OAuth is configured. Permissions can be set before an account is connected."
                  )
                }
                actions={
                  <>
                    {!github ? (
                      <Button
                        type="button"
                        disabled={busyId === "ensure-github"}
                        onClick={() => void ensureGithub()}
                        className={PRIMARY_BUTTON}
                      >
                        {busyId === "ensure-github" ? null : (
                          <Plus className="size-4" aria-hidden />
                        )}
                        {busyId === "ensure-github"
                          ? "Adding…"
                          : "Add GitHub tool"}
                      </Button>
                    ) : null}
                    {github && !github.connected && oauthReady ? (
                      <a
                        href="/api/org/tools/github/connect"
                        className={cn(buttonVariants(), PRIMARY_BUTTON)}
                      >
                        Connect GitHub
                        <ArrowUpRight className="size-4" aria-hidden />
                      </a>
                    ) : null}
                    {github?.connected ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busyId === github.id}
                        onClick={() => void disconnect(github)}
                        className="h-9 gap-1.5 rounded-[var(--radius)] border-[var(--danger-border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                      >
                        <Unplug className="size-4" aria-hidden />
                        {busyId === github.id ? "Disconnecting…" : "Disconnect"}
                      </Button>
                    ) : null}
                  </>
                }
                footer={
                  github && mockAiEnabled ? (
                    <span data-testid="mock-tool-hint">
                      To test this rule, send a session message containing{" "}
                      <code className="rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
                        [mock_tool:github]
                      </code>
                      .
                    </span>
                  ) : null
                }
              >
                {github ? (
                  <ConnectorSection
                    title="Permission"
                    description="How agents may invoke GitHub in sessions. Individual agents can override this on the Agents page."
                  >
                    <SegmentedControl
                      aria-label="GitHub permission"
                      options={PERMISSIONS}
                      value={github.permission}
                      disabled={busyId === github.id}
                      itemTestId={(value) => `permission-${value}`}
                      onValueChange={(value) =>
                        void setPermission(github, value)
                      }
                    />
                    {activePermission ? (
                      <p className="mt-2.5 text-[13px] text-[var(--muted-foreground)]">
                        {activePermission.hint}
                      </p>
                    ) : null}
                  </ConnectorSection>
                ) : (
                  <div className="border-t border-[var(--border-subtle)] px-6 py-5">
                    <EmptyState
                      icon={Plug}
                      title="GitHub isn't added yet"
                      description="You can set permissions before connecting your GitHub account."
                      className="py-6"
                    />
                  </div>
                )}
              </ConnectorCard>
              {panelFor("linear", <LinearMark />)}
              {panelFor("slack", <SlackMark />)}
              {panelFor("notion", <NotionMark />)}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
