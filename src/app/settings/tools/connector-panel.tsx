"use client";

import { useState, type ReactNode } from "react";
import { ArrowUpRight, KeyRound, Plug, Plus, Send, ShieldOff, Unplug } from "lucide-react";
import {
  ConnectorCard,
  ConnectorSection,
  ConnectorStatus,
} from "@/components/connector-card";
import { EmptyState } from "@/components/empty-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  connectorHealth,
  readLinearSettings,
  readSlackSettings,
  type ConnectorName,
} from "@/lib/connectors/types";
import { cn } from "@/lib/utils";

export type PublicTool = {
  id: string;
  toolName: string;
  status: string;
  permission: "allowed" | "restricted" | "requires_checkpoint";
  connected: boolean;
  accountLogin: string | null;
  demo: boolean;
  settings: Record<string, unknown>;
  grantedScopes: string[];
  lastError: string | null;
  lastErrorAt: string | null;
  rateLimitedUntil: string | null;
  revokedAt: string | null;
};

export type Available = {
  toolName: string;
  auth: "oauth" | "webhook";
  oauthConfigured: boolean;
  demoAvailable: boolean;
  scopes: string[];
  reads: string[];
  writes: string[];
};

export const PERMISSIONS = [
  {
    value: "allowed" as const,
    label: "Allowed",
    hint: "Agents may use this tool freely. Writes still wait for a checkpoint.",
  },
  {
    value: "restricted" as const,
    label: "Restricted",
    hint: "The tool is off for agents and for automatic lookups.",
  },
  {
    value: "requires_checkpoint" as const,
    label: "Requires checkpoint",
    hint: "A human must approve before the tool runs.",
  },
];

export const PRIMARY_BUTTON =
  "h-9 gap-1.5 rounded-[var(--radius)] border-transparent bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--mp-accent-hover)] hover:text-white disabled:opacity-80";

const DANGER_BUTTON =
  "h-9 gap-1.5 rounded-[var(--radius)] border-[var(--danger-border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]";

const COPY: Record<
  Exclude<ConnectorName, "github">,
  { label: string; blurb: string; connectHint: string; envHint: string }
> = {
  linear: {
    label: "Linear",
    blurb:
      "Related issues appear in incident and architecture sessions. Creating an issue always waits for a checkpoint.",
    connectHint: "Sign in with Linear to read issues and create them after approval.",
    envHint: "Add LINEAR_CLIENT_ID and LINEAR_CLIENT_SECRET to the server environment to enable sign-in.",
  },
  slack: {
    label: "Slack",
    blurb:
      "Posts to one channel when a checkpoint is waiting or a handoff brief is ready. Never reads Slack.",
    connectHint: "Paste the incoming webhook URL for the channel you want notified.",
    envHint: "Create an incoming webhook in Slack and paste its URL here.",
  },
  notion: {
    label: "Notion",
    blurb: "Searches pages shared with the integration for related context. Read only.",
    connectHint: "Sign in with Notion and share the pages you want searchable.",
    envHint: "Add NOTION_CLIENT_ID and NOTION_CLIENT_SECRET to the server environment to enable sign-in.",
  },
};

function HealthBadge({ tool }: { tool: PublicTool }) {
  const health = connectorHealth(tool);
  if (!health || health === "ok") return null;
  const text =
    health === "rate_limited"
      ? "Slowed down by the provider"
      : health === "revoked"
        ? "Access revoked"
        : "Last request failed";
  return (
    <span
      className="meta-pill border-dashed text-[var(--danger)]"
      data-testid={`connector-health-${tool.toolName}`}
      data-health={health}
      title={tool.lastError ?? undefined}
    >
      {text}
    </span>
  );
}

export function ConnectorPanel({
  name,
  logo,
  tool,
  available,
  mockAiEnabled,
  canManage,
  busy,
  onAdd,
  onPermission,
  onConnection,
  onSettings,
  onDisconnect,
  onRevoke,
  onTest,
}: {
  name: Exclude<ConnectorName, "github">;
  logo: ReactNode;
  tool: PublicTool | undefined;
  available: Available | undefined;
  mockAiEnabled: boolean;
  canManage: boolean;
  busy: boolean;
  onAdd: () => Promise<void>;
  onPermission: (permission: PublicTool["permission"]) => Promise<void>;
  onConnection: (body: Record<string, unknown>) => Promise<void>;
  onSettings: (settings: Record<string, unknown>) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onRevoke: () => Promise<void>;
  onTest: () => Promise<void>;
}) {
  const copy = COPY[name];
  const oauthReady = Boolean(available?.oauthConfigured);
  const demoReady = Boolean(available?.demoAvailable) && mockAiEnabled;
  const connected = Boolean(tool?.connected);
  const activePermission = PERMISSIONS.find((p) => p.value === tool?.permission);

  return (
    <ConnectorCard
      data-testid={`connector-${name}`}
      logo={logo}
      name={copy.label}
      badges={
        <>
          <ConnectorStatus connected={connected} />
          {tool?.demo ? (
            <span className="meta-pill" data-testid={`connector-demo-${name}`}>
              Demo data
            </span>
          ) : null}
          {tool ? <HealthBadge tool={tool} /> : null}
          {available?.auth === "oauth" ? (
            <span
              className={cn(
                "meta-pill",
                oauthReady ? "text-[var(--muted-foreground)]" : "border-dashed text-[var(--text-tertiary)]"
              )}
              title={oauthReady ? undefined : copy.envHint}
            >
              <KeyRound className="size-3" aria-hidden />
              {oauthReady ? "Sign-in configured" : "Sign-in not configured"}
            </span>
          ) : null}
        </>
      }
      description={
        connected ? (
          <>
            Connected to{" "}
            <span className="font-medium text-[var(--foreground)]">
              {tool?.accountLogin ?? copy.label}
            </span>
            . {copy.blurb}
          </>
        ) : (
          copy.blurb
        )
      }
      actions={
        <>
          {!tool ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void onAdd()}
              className={PRIMARY_BUTTON}
              data-testid={`add-${name}`}
            >
              <Plus className="size-4" aria-hidden />
              Add {copy.label}
            </Button>
          ) : null}
          {tool && !connected && available?.auth === "oauth" && oauthReady && canManage ? (
            <a href={`/api/org/tools/${name}/connect`} className={cn(buttonVariants(), PRIMARY_BUTTON)}>
              Connect {copy.label}
              <ArrowUpRight className="size-4" aria-hidden />
            </a>
          ) : null}
          {tool && !connected && available?.auth === "oauth" && demoReady && canManage ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void onConnection({ mode: "demo" })}
              className="h-9 rounded-[var(--radius)]"
              data-testid={`connect-demo-${name}`}
            >
              Use demo data
            </Button>
          ) : null}
          {tool && connected && canManage ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void onDisconnect()}
              className={DANGER_BUTTON}
              data-testid={`disconnect-${name}`}
            >
              <Unplug className="size-4" aria-hidden />
              Disconnect
            </Button>
          ) : null}
          {tool && connected && canManage && available?.auth === "oauth" ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void onRevoke()}
              className={DANGER_BUTTON}
              data-testid={`revoke-${name}`}
              title="Also asks the provider to invalidate the token where supported"
            >
              <ShieldOff className="size-4" aria-hidden />
              Revoke access
            </Button>
          ) : null}
        </>
      }
      footer={
        tool && mockAiEnabled && name !== "slack" ? (
          <span>
            To test the permission rule, send a session message containing{" "}
            <code className="rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
              [mock_tool:{name}]
            </code>
            .
          </span>
        ) : tool && tool.lastError ? (
          <span data-testid={`connector-last-error-${name}`}>{tool.lastError}</span>
        ) : null
      }
    >
      {!tool ? (
        <div className="border-t border-[var(--border-subtle)] px-6 py-5">
          <EmptyState
            icon={Plug}
            title={`${copy.label} isn't added yet`}
            description="You can set permissions before connecting."
            className="py-6"
          />
        </div>
      ) : (
        <>
          <ConnectorSection
            title="Permission"
            description={`How agents may use ${copy.label} in sessions. Individual agents can override this on the Agents page.`}
          >
            <SegmentedControl
              aria-label={`${copy.label} permission`}
              options={PERMISSIONS}
              value={tool.permission}
              disabled={busy}
              itemTestId={(value) => `permission-${name}-${value}`}
              onValueChange={(value) => void onPermission(value)}
            />
            {activePermission ? (
              <p className="mt-2.5 text-[13px] text-[var(--muted-foreground)]">{activePermission.hint}</p>
            ) : null}
            {available ? (
              <p className="mt-2 text-[12px] text-[var(--text-tertiary)]" data-testid={`connector-scopes-${name}`}>
                Access requested: {available.scopes.join(", ")}.
                {available.reads.length > 0 ? ` Reads: ${available.reads.join(", ").replace(/_/g, " ")}.` : ""}
                {available.writes.length > 0
                  ? ` Writes (always behind a checkpoint): ${available.writes.join(", ").replace(/_/g, " ")}.`
                  : " No writes."}
              </p>
            ) : null}
          </ConnectorSection>

          {name === "slack" ? (
            <SlackSections
              tool={tool}
              connected={connected}
              canManage={canManage}
              busy={busy}
              onConnection={onConnection}
              onSettings={onSettings}
              onTest={onTest}
            />
          ) : null}

          {name === "linear" && connected ? (
            <LinearSettings tool={tool} canManage={canManage} busy={busy} onSettings={onSettings} />
          ) : null}
        </>
      )}
    </ConnectorCard>
  );
}

function SlackSections({
  tool,
  connected,
  canManage,
  busy,
  onConnection,
  onSettings,
  onTest,
}: {
  tool: PublicTool;
  connected: boolean;
  canManage: boolean;
  busy: boolean;
  onConnection: (body: Record<string, unknown>) => Promise<void>;
  onSettings: (settings: Record<string, unknown>) => Promise<void>;
  onTest: () => Promise<void>;
}) {
  const settings = readSlackSettings(tool.settings);
  const [webhook, setWebhook] = useState("");
  const [channel, setChannel] = useState("");

  return (
    <>
      {!connected ? (
        <ConnectorSection
          title="Channel"
          description="Create an incoming webhook in Slack for the channel that should receive notices, then paste its URL. The URL is stored encrypted."
        >
          {canManage ? (
            <form
              className="space-y-2"
              data-testid="slack-webhook-form"
              onSubmit={(e) => {
                e.preventDefault();
                void onConnection({ mode: "webhook", webhook_url: webhook, channel_label: channel });
              }}
            >
              <Input
                value={webhook}
                onChange={(e) => setWebhook(e.target.value)}
                placeholder="https://hooks.slack.com/services/…"
                aria-label="Incoming webhook URL"
                data-testid="slack-webhook-url"
              />
              <Input
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="Channel name, for your reference (optional)"
                aria-label="Channel label"
                maxLength={80}
                data-testid="slack-channel-label"
              />
              <Button type="submit" disabled={busy || !webhook.trim()} className={PRIMARY_BUTTON} data-testid="slack-webhook-save">
                Connect channel
              </Button>
            </form>
          ) : (
            <p className="text-sm text-[var(--muted-foreground)]">
              A workspace Owner or Admin can connect a channel.
            </p>
          )}
        </ConnectorSection>
      ) : (
        <ConnectorSection
          title="Notifications"
          description="What gets posted. Messages never include session text and always carry a link."
        >
          <div className="space-y-2.5" data-testid="slack-settings">
            <ToggleRow
              id="slack-checkpoint"
              label="A checkpoint is waiting"
              checked={settings.notify_checkpoint_waiting}
              disabled={busy || !canManage}
              onChange={(checked) => void onSettings({ ...settings, notify_checkpoint_waiting: checked })}
              testId="slack-toggle-checkpoint"
            />
            <ToggleRow
              id="slack-handoff"
              label="A handoff brief is ready"
              checked={settings.notify_handoff_ready}
              disabled={busy || !canManage}
              onChange={(checked) => void onSettings({ ...settings, notify_handoff_ready: checked })}
              testId="slack-toggle-handoff"
            />
            <ToggleRow
              id="slack-title"
              label="Include the session title (off keeps messages anonymous)"
              checked={settings.include_session_title}
              disabled={busy || !canManage}
              onChange={(checked) => void onSettings({ ...settings, include_session_title: checked })}
              testId="slack-toggle-title"
            />
            {tool.permission === "restricted" ? (
              <p className="text-[13px] text-[var(--danger)]" data-testid="slack-restricted-note">
                Slack is restricted, so nothing is sent. Set it to Allowed to post notices.
              </p>
            ) : null}
            {canManage ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void onTest()}
                className="h-9 gap-1.5 rounded-[var(--radius)]"
                data-testid="slack-send-test"
              >
                <Send className="size-4" aria-hidden />
                Send a test message
              </Button>
            ) : null}
          </div>
        </ConnectorSection>
      )}
    </>
  );
}

function LinearSettings({
  tool,
  canManage,
  busy,
  onSettings,
}: {
  tool: PublicTool;
  canManage: boolean;
  busy: boolean;
  onSettings: (settings: Record<string, unknown>) => Promise<void>;
}) {
  const settings = readLinearSettings(tool.settings);
  const [teamKey, setTeamKey] = useState(settings.team_key ?? "");
  return (
    <ConnectorSection
      title="Issues"
      description="Which Linear team receives issues created from sessions. Leave blank to use the first team the connection can see."
    >
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void onSettings({ team_key: teamKey.trim() || null });
        }}
      >
        <Input
          value={teamKey}
          onChange={(e) => setTeamKey(e.target.value.toUpperCase())}
          placeholder="Team key, e.g. OPS"
          aria-label="Linear team key"
          maxLength={10}
          className="w-44"
          disabled={!canManage}
          data-testid="linear-team-key"
        />
        {canManage ? (
          <Button type="submit" variant="outline" disabled={busy} className="h-9 rounded-[var(--radius)]" data-testid="linear-team-save">
            Save
          </Button>
        ) : null}
      </form>
    </ConnectorSection>
  );
}

function ToggleRow({
  id,
  label,
  checked,
  disabled,
  onChange,
  testId,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  testId: string;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--foreground)]">
      <input
        id={id}
        type="checkbox"
        className="size-4 accent-[var(--accent)]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        data-testid={testId}
      />
      {label}
    </label>
  );
}
