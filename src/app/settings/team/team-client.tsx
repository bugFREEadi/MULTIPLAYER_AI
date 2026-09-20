"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

type OrgInvite = {
  id: string;
  email: string;
  expiresAt: string | null;
  createdAt: string | null;
  accepted: boolean;
  invitePath: string;
};

export default function TeamClient() {
  const [invites, setInvites] = useState<OrgInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [lastUrl, setLastUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/org/invites");
    const data = (await res.json().catch(() => null)) as {
      invites?: OrgInvite[];
      error?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error ?? `Failed to load (${res.status})`);
      setLoading(false);
      return;
    }
    setInvites(data?.invites ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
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
        throw new Error(data?.error ?? `Create failed (${res.status})`);
      }
      setLastUrl(data.invite.inviteUrl);
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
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

  const pending = invites.filter((i) => !i.accepted);

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="team">
        <PageHeader
          section="team"
          title="Team & org invites"
          description="Invite teammates into your organization. They must sign in with the invited email. For external freelancers on a single session, use a collaborator invite from the session members panel instead."
        />

        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        <Card className="settings-card gap-0 py-0">
          <CardHeader className="space-y-2 px-0 pb-0 pt-0">
            <p className="text-section-label">Invite</p>
            <CardTitle className="text-xl font-semibold text-[var(--foreground)]">
              Invite to organization
            </CardTitle>
            <CardDescription className="card-prose">
              Generate a one-time link. The recipient must authenticate with the
              same email address.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-6">
            <form onSubmit={onCreate} className="space-y-5">
              <div className="space-y-2.5">
                <Label
                  htmlFor="invite-email"
                  className="form-label"
                >
                  Email
                </Label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                  <Input
                    id="invite-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    className="section-ring-focus h-11 flex-1 bg-[var(--surface-2)] text-base"
                  />
                  <Button
                    type="submit"
                    disabled={saving}
                    size="lg"
                    className="h-11 shrink-0 btn-section px-6 text-base font-semibold"
                  >
                    {saving ? "Generating…" : "Generate link"}
                  </Button>
                </div>
                <p className="form-helper">
                  Links expire automatically. Share them only with the intended
                  teammate.
                </p>
              </div>

              {lastUrl ? (
                <>
                  <Separator className="bg-[var(--border)]" />
                  <div className="section-callout rounded-xl px-4 py-4">
                    <p className="section-callout-title text-sm">
                      Invite link ready
                    </p>
                    <p className="form-helper mt-2 break-all font-mono text-xs">
                      {lastUrl}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copyUrl()}
                      className="section-highlight mt-3 border-[var(--section-accent)]/40 bg-transparent hover:bg-[var(--section-accent-muted)]"
                    >
                      {copied ? "Copied" : "Copy link"}
                    </Button>
                  </div>
                </>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-section-label">Queue</p>
              <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                Pending invites
              </h2>
            </div>
            {!loading ? (
              <Badge
                variant="secondary"
                className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
              >
                {pending.length} pending
              </Badge>
            ) : null}
          </div>

          {loading ? (
            <p className="card-prose">Loading…</p>
          ) : pending.length === 0 ? (
            <div className="settings-empty">
              <p className="text-lg font-semibold text-[var(--foreground)]">
                No pending invites.
              </p>
              <p className="card-prose mx-auto mt-2 max-w-md">
                When you generate a link above, unanswered invites will appear
                here until they are accepted or expire.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {pending.map((i) => (
                <li key={i.id}>
                  <Card className="settings-card gap-0 py-0 section-card-hover transition-colors">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <p className="truncate font-mono text-base font-medium text-[var(--foreground)]">
                          {i.email}
                        </p>
                        <p className="form-helper">
                          Expires{" "}
                          {i.expiresAt
                            ? new Date(i.expiresAt).toLocaleString()
                            : "—"}
                        </p>
                        <p className="truncate font-mono text-xs text-[var(--muted-foreground)]">
                          {i.invitePath}
                        </p>
                      </div>
                      <Badge className="rounded-full border border-[var(--accent-cream-border)] bg-[var(--accent-cream)] text-[var(--accent-cream-fg)]">
                        pending
                      </Badge>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
