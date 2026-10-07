"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OnboardingStep } from "@/lib/onboarding/onboarding-shared";

type TemplateCard = {
  id: string;
  label: string;
  description: string;
};

type Props = {
  initialStep: OnboardingStep;
  initialOrgName: string;
  templates: TemplateCard[];
};

const STEP_META: Record<
  Exclude<OnboardingStep, "done">,
  { index: number; title: string; subtitle: string }
> = {
  workspace: {
    index: 1,
    title: "Name your workspace",
    subtitle: "This is your team’s home in Multiplayer AI. You can change it later.",
  },
  invite_team: {
    index: 2,
    title: "Invite teammates",
    subtitle: "Optional — generate a link now, or skip and invite later from Settings → Team.",
  },
  first_session: {
    index: 3,
    title: "Start your first session",
    subtitle: "Pick a session type to begin, or skip and create one from Sessions anytime.",
  },
};

const FEATURED_IDS = ["incident_response", "architecture_decision"] as const;

export default function OnboardingClient({
  initialStep,
  initialOrgName,
  templates,
}: Props) {
  const router = useRouter();
  const [step, setStep] = useState<Exclude<OnboardingStep, "done">>(
    initialStep === "done" ? "first_session" : initialStep
  );
  const [orgName, setOrgName] = useState(initialOrgName);
  const [workspaceInput, setWorkspaceInput] = useState(initialOrgName);
  const [inviteEmail, setInviteEmail] = useState("");
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const meta = STEP_META[step];
  const otherTemplates = useMemo(
    () => templates.filter((t) => !(FEATURED_IDS as readonly string[]).includes(t.id)),
    [templates]
  );
  const featured = useMemo(
    () =>
      FEATURED_IDS.map((id) => templates.find((t) => t.id === id)).filter(
        Boolean
      ) as TemplateCard[],
    [templates]
  );

  async function patchOnboarding(body: Record<string, unknown>) {
    const res = await fetch("/api/me/onboarding", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as {
      step?: OnboardingStep;
      org?: { name: string };
      completed?: boolean;
      error?: string;
    } | null;
    if (!res.ok) {
      throw new Error(data?.error ?? `Request failed (${res.status})`);
    }
    return data;
  }

  async function onSaveWorkspace(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await patchOnboarding({
        action: "finish_workspace",
        name: workspaceInput.trim(),
        skip: false,
      });
      if (data?.org?.name) setOrgName(data.org.name);
      setStep("invite_team");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save workspace");
    } finally {
      setBusy(false);
    }
  }

  async function onSkipWorkspace() {
    setBusy(true);
    setError(null);
    try {
      await patchOnboarding({ action: "finish_workspace", skip: true });
      setStep("invite_team");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not continue");
    } finally {
      setBusy(false);
    }
  }

  async function onCreateInvite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCopied(false);
    setLastInviteUrl(null);
    try {
      const res = await fetch("/api/org/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim() }),
      });
      const data = (await res.json().catch(() => null)) as {
        invite?: { inviteUrl?: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.invite?.inviteUrl) {
        throw new Error(data?.error ?? `Invite failed (${res.status})`);
      }
      setLastInviteUrl(data.invite.inviteUrl);
      setInviteEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite failed");
    } finally {
      setBusy(false);
    }
  }

  async function onContinueFromInvites() {
    setBusy(true);
    setError(null);
    try {
      await patchOnboarding({
        action: "advance",
        step: "first_session",
      });
      setStep("first_session");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not continue");
    } finally {
      setBusy(false);
    }
  }

  async function completeAndGo(href: string) {
    await patchOnboarding({ action: "complete" });
    router.replace(href);
  }

  async function onSkipFirstSession() {
    setBusy(true);
    setError(null);
    try {
      await completeAndGo("/sessions");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish");
      setBusy(false);
    }
  }

  async function onCreateFirstSession(templateId: string | null) {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      if (templateId) {
        body.session_template = templateId;
      }
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as {
        session?: { id: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.session?.id) {
        throw new Error(data?.error ?? `Create failed (${res.status})`);
      }
      await patchOnboarding({ action: "complete" });
      router.replace(`/sessions/${data.session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create session");
      setBusy(false);
    }
  }

  async function copyInvite() {
    if (!lastInviteUrl) return;
    try {
      await navigator.clipboard.writeText(lastInviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function TemplateButton({
    label,
    description,
    onPick,
  }: {
    label: string;
    description: string;
    onPick: () => void;
  }) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={onPick}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left transition-colors hover:border-[var(--accent-pink)]/50 hover:bg-[var(--surface-hover)] disabled:opacity-60"
      >
        <span className="block text-sm font-medium text-[var(--foreground)]">
          {label}
        </span>
        <span className="mt-1 block text-sm text-[var(--muted-foreground)]">
          {description}
        </span>
      </button>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
      <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-tertiary)]">
        Step {meta.index} of 3
      </p>
      <div className="mt-2 flex gap-1.5" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={`h-1 flex-1 rounded-full ${
              n <= meta.index
                ? "bg-[var(--accent-pink)]"
                : "bg-[var(--border-subtle)]"
            }`}
          />
        ))}
      </div>

      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-[var(--foreground)]">
        {meta.title}
      </h1>
      <p className="mt-2 text-sm text-[var(--page-subtitle)]">{meta.subtitle}</p>

      {error ? (
        <p className="mt-4 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      {step === "workspace" ? (
        <form onSubmit={onSaveWorkspace} className="mt-8 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="workspace-name">Workspace name</Label>
            <Input
              id="workspace-name"
              value={workspaceInput}
              onChange={(e) => setWorkspaceInput(e.target.value)}
              disabled={busy}
              autoFocus
              maxLength={120}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || !workspaceInput.trim()}>
              {busy ? "Saving…" : "Continue"}
            </Button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onSkipWorkspace()}
              className="text-sm text-[var(--muted-foreground)] hover:underline disabled:opacity-60"
            >
              Skip for now
            </button>
          </div>
        </form>
      ) : null}

      {step === "invite_team" ? (
        <div className="mt-8 space-y-6">
          <p className="text-sm text-[var(--muted-foreground)]">
            Workspace: <span className="text-[var(--foreground)]">{orgName}</span>
          </p>
          <form onSubmit={onCreateInvite} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="invite-email">Teammate email</Label>
              <Input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="alex@company.com"
                disabled={busy}
              />
            </div>
            <Button type="submit" disabled={busy || !inviteEmail.trim()}>
              {busy ? "Generating…" : "Generate invite link"}
            </Button>
          </form>

          {lastInviteUrl ? (
            <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-3">
              <p className="text-xs uppercase tracking-wide text-[var(--text-tertiary)]">
                Invite link
              </p>
              <p className="mt-1 break-all font-mono text-xs text-[var(--foreground)]">
                {lastInviteUrl}
              </p>
              <button
                type="button"
                onClick={() => void copyInvite()}
                className="mt-2 text-sm text-[var(--accent-pink)] hover:underline"
              >
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={busy}
              onClick={() => void onContinueFromInvites()}
            >
              Continue
            </Button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onContinueFromInvites()}
              className="text-sm text-[var(--muted-foreground)] hover:underline disabled:opacity-60"
            >
              Skip for now
            </button>
          </div>
        </div>
      ) : null}

      {step === "first_session" ? (
        <div className="mt-8 space-y-4">
          <TemplateButton
            label="Generic"
            description="Plain multiplayer chat — no extra panels."
            onPick={() => void onCreateFirstSession(null)}
          />
          {featured.map((t) => (
            <TemplateButton
              key={t.id}
              label={t.label}
              description={t.description}
              onPick={() => void onCreateFirstSession(t.id)}
            />
          ))}
          {otherTemplates.length > 0 ? (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-tertiary)]">
                More types
              </p>
              {otherTemplates.map((t) => (
                <TemplateButton
                  key={t.id}
                  label={t.label}
                  description={t.description}
                  onPick={() => void onCreateFirstSession(t.id)}
                />
              ))}
            </div>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => void onSkipFirstSession()}
            className="pt-2 text-sm text-[var(--muted-foreground)] hover:underline disabled:opacity-60"
          >
            Skip for now — go to sessions
          </button>
        </div>
      ) : null}
    </main>
  );
}
