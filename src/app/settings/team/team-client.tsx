"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import {
  Check,
  Copy,
  Link2,
  Mail,
  MailPlus,
  Send,
  Users,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type OrgInvite = {
  id: string;
  email: string;
  expiresAt: string | null;
  createdAt: string | null;
  accepted: boolean;
  invitePath: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function initials(label: string) {
  const parts = label
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  const chars = parts.length > 1 ? parts[0][0] + parts[1][0] : label.slice(0, 2);
  return chars.toUpperCase();
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function expiryLabel(iso: string | null, now: number) {
  if (!iso) return "No expiry set";
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return `Expired ${formatDate(iso)}`;
  const days = Math.floor(ms / DAY_MS);
  const hours = Math.max(1, Math.round(ms / (60 * 60 * 1000)));
  const rel =
    days >= 1 ? `${days} day${days === 1 ? "" : "s"}` : `${hours} hour${hours === 1 ? "" : "s"}`;
  return `Expires in ${rel} · ${formatDate(iso)}`;
}

function shortPath(path: string) {
  const token = path.split("/").pop() ?? path;
  return `/invite/org/${token.slice(0, 8)}…`;
}

function Avatar({
  label,
  imageUrl,
  tone = "solid",
}: {
  label: string;
  imageUrl?: string | null;
  tone?: "solid" | "muted";
}) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt=""
        className="size-9 shrink-0 rounded-full object-cover ring-1 ring-[var(--border-subtle)]"
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold tracking-wide",
        tone === "solid"
          ? "bg-[var(--mp-ink)] text-[var(--mp-cream)]"
          : "border border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--muted-foreground)]"
      )}
    >
      {initials(label)}
    </span>
  );
}

function CopyIconButton({
  copied,
  onCopy,
  label,
  testId,
}: {
  copied: boolean;
  onCopy: () => void;
  label: string;
  testId?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={label}
        data-testid={testId}
        onClick={onCopy}
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius)] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
          copied
            ? "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]"
            : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
        )}
      >
        {copied ? (
          <Check className="size-4" strokeWidth={2} aria-hidden />
        ) : (
          <Copy className="size-4" strokeWidth={1.75} aria-hidden />
        )}
      </TooltipTrigger>
      <TooltipContent
        side="top"
        className="border border-[var(--border)] bg-[var(--surface-2)] text-[var(--foreground)] shadow-md"
      >
        {copied ? "Copied" : label}
      </TooltipContent>
    </Tooltip>
  );
}

export default function TeamClient() {
  const { user, isLoaded } = useUser();
  const [invites, setInvites] = useState<OrgInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [lastUrl, setLastUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/org/invites");
    const data = (await res.json().catch(() => null)) as {
      invites?: OrgInvite[];
      error?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error ?? `Couldn't load invites (error ${res.status}).`);
      setLoading(false);
      return;
    }
    setInvites(data?.invites ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const onWs = () => void load();
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setCopied(false);
    setLastUrl(null);
    try {
      const res = await fetch("/api/org/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json().catch(() => null)) as {
        invite?: { inviteUrl?: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.invite?.inviteUrl) {
        throw new Error(
          data?.error ?? `Couldn't create invite (error ${res.status}).`
        );
      }
      setLastUrl(data.invite.inviteUrl);
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create invite.");
    } finally {
      setSaving(false);
    }
  }

  async function copyUrl() {
    if (!lastUrl) return;
    try {
      await navigator.clipboard.writeText(lastUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function copyInvite(invite: OrgInvite) {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${invite.invitePath}`
      );
      setCopiedInviteId(invite.id);
    } catch {
      setCopiedInviteId(null);
    }
  }

  const pending = invites.filter((i) => !i.accepted);
  const awaitingCount = pending.filter(
    (i) => !i.expiresAt || new Date(i.expiresAt).getTime() > now
  ).length;

  const selfName =
    user?.fullName?.trim() || user?.username || user?.firstName || "You";
  const selfEmail = user?.primaryEmailAddress?.emailAddress ?? "";
  const joined = invites.filter(
    (i) =>
      i.accepted && i.email.toLowerCase() !== selfEmail.toLowerCase()
  );
  const memberCount = 1 + joined.length;

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="team">
        <PageHeader
          section="team"
          title="Team & org invites"
          description="See who’s in your organization and invite teammates. Invitees must sign in with the email you invite. For an outside collaborator on a single session, invite them from that session’s members panel instead."
        />

        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="px-6 pt-6 pb-5">
            <p className="text-section-label">Invite</p>
            <h2 className="app-card-title mt-1.5">Invite to organization</h2>
            <p className="app-card-description">
              Generate a one-time link for a teammate. They must sign in with
              the same email address to join.
            </p>
          </div>

          <form
            onSubmit={onCreate}
            className="border-t border-[var(--border-subtle)] px-6 py-5"
          >
            <div className="max-w-2xl space-y-2">
              <Label htmlFor="invite-email" className="form-label text-sm">
                Email
              </Label>
              <InputGroup className="h-10">
                <InputGroupAddon align="inline-start" className="pl-3">
                  <Mail className="size-4" aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  id="invite-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="text-sm"
                />
                <InputGroupAddon align="inline-end" className="pr-1">
                  <InputGroupButton
                    type="submit"
                    disabled={saving}
                    data-testid="generate-invite"
                    className="h-8 gap-1.5 rounded-[calc(var(--radius)-1px)] bg-[var(--accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--mp-accent-hover)] hover:text-white disabled:opacity-80"
                  >
                    {saving ? null : <Send className="size-3.5" aria-hidden />}
                    {saving ? "Generating…" : "Generate link"}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <p className="text-xs text-[var(--text-tertiary)]">
                Links expire automatically. Share them only with the teammate
                you invited.
              </p>
            </div>

            {lastUrl ? (
              <div
                className="mt-5 max-w-2xl rounded-[var(--radius-card)] border border-[var(--success-border)] bg-[var(--success-bg)] p-3"
                data-testid="invite-link-ready"
              >
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--success)]">
                  <Check className="size-3.5" strokeWidth={2.25} aria-hidden />
                  Invite link ready. Copy it and send it to your teammate.
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <InputGroup className="h-9 bg-[var(--surface)]">
                    <InputGroupAddon align="inline-start" className="pl-3">
                      <Link2 className="size-4" aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                      readOnly
                      value={lastUrl}
                      aria-label="Invite link"
                      onFocus={(e) => e.currentTarget.select()}
                      className="font-mono text-xs"
                    />
                  </InputGroup>
                  <CopyIconButton
                    copied={copied}
                    onCopy={() => void copyUrl()}
                    label="Copy invite link"
                  />
                </div>
              </div>
            ) : null}
          </form>
        </section>

        <section className="space-y-4" data-testid="org-members">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Organization</p>
              <h2 className="app-card-title mt-1.5">Members</h2>
            </div>
            {!loading ? (
              <span className="meta-pill">
                <Users
                  className="size-3 text-[var(--text-tertiary)]"
                  aria-hidden
                />
                {memberCount} member{memberCount === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>

          <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
            <ul className="divide-y divide-[var(--border-subtle)]">
              <li
                className="flex items-center gap-3 px-5 py-3.5"
                data-testid="member-self"
              >
                {isLoaded ? (
                  <Avatar
                    label={selfName}
                    imageUrl={user?.hasImage ? user.imageUrl : null}
                  />
                ) : (
                  <span className="size-9 shrink-0 animate-pulse rounded-full bg-[var(--surface-2)]" />
                )}
                <div className="min-w-0 flex-1">
                  {isLoaded ? (
                    <>
                      <p className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                        <span className="truncate">{selfName}</span>
                        <span className="meta-pill h-5 px-2 text-[11px] text-[var(--muted-foreground)]">
                          You
                        </span>
                      </p>
                      {selfEmail ? (
                        <p className="truncate text-[13px] text-[var(--text-tertiary)]">
                          {selfEmail}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <span className="block h-3 w-28 animate-pulse rounded-sm bg-[var(--surface-2)]" />
                      <span className="mt-1.5 block h-2.5 w-40 animate-pulse rounded-sm bg-[var(--surface-2)]" />
                    </>
                  )}
                </div>
                <span className="meta-pill meta-pill-success shrink-0">
                  <span className="meta-pill-dot" aria-hidden />
                  Joined
                </span>
              </li>
              {joined.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-3 px-5 py-3.5"
                  data-testid={`member-${m.id}`}
                >
                  <Avatar label={m.email} tone="muted" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                      {m.email}
                    </p>
                    <p className="truncate text-[13px] text-[var(--text-tertiary)]">
                      Joined via invite
                      {m.createdAt ? ` · invited ${formatDate(m.createdAt)}` : ""}
                    </p>
                  </div>
                  <span className="meta-pill meta-pill-success shrink-0">
                    <span className="meta-pill-dot" aria-hidden />
                    Joined
                  </span>
                </li>
              ))}
            </ul>
            <p className="border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-5 py-2.5 text-xs text-[var(--text-tertiary)]">
              Shows you and teammates who joined with an invite link.
            </p>
          </div>
        </section>

        <section className="space-y-4" data-testid="pending-invites">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Invites</p>
              <h2 className="app-card-title mt-1.5">Pending invites</h2>
            </div>
            {!loading ? (
              <span className="meta-pill">
                {awaitingCount} awaiting response
              </span>
            ) : null}
          </div>

          {loading ? (
            <div className="app-card h-20 animate-pulse" aria-busy="true" />
          ) : pending.length === 0 ? (
            <EmptyState
              icon={MailPlus}
              title="No pending invites"
              description="Invites you generate above stay here until they’re accepted or expire."
              className="py-12"
              data-testid="invites-empty"
            />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
              {pending.map((i) => {
                const expired = Boolean(
                  i.expiresAt && new Date(i.expiresAt).getTime() <= now
                );
                return (
                  <li
                    key={i.id}
                    data-testid={`invite-row-${i.id}`}
                    className={cn(
                      "flex flex-wrap items-center gap-3 px-5 py-3.5 transition-colors hover:bg-[color-mix(in_srgb,var(--surface-2)_35%,transparent)] sm:flex-nowrap",
                      expired && "opacity-75"
                    )}
                  >
                    <span
                      aria-hidden
                      className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-[var(--border)] text-[var(--text-tertiary)]"
                    >
                      <Mail className="size-4" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                        {i.email}
                      </p>
                      <p className="truncate text-[13px] text-[var(--text-tertiary)]">
                        {expiryLabel(i.expiresAt, now)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "meta-pill shrink-0",
                        expired
                          ? "text-[var(--muted-foreground)]"
                          : "meta-pill-pending"
                      )}
                      data-testid={`invite-status-${i.id}`}
                    >
                      <span className="meta-pill-dot" aria-hidden />
                      {expired ? "Expired" : "Pending"}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <code
                        className="hidden rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-1 font-mono text-[11px] text-[var(--muted-foreground)] md:inline-block"
                        title={i.invitePath}
                      >
                        {shortPath(i.invitePath)}
                      </code>
                      <CopyIconButton
                        copied={copiedInviteId === i.id}
                        onCopy={() => void copyInvite(i)}
                        label="Copy invite link"
                        testId={`copy-invite-${i.id}`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
