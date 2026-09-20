"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type InvitePreview = {
  email: string;
  role: string;
  externalOrgName: string | null;
  expiresAt: string;
  expired: boolean;
  accepted: boolean;
  sessionTitle: string | null;
  sessionId: string;
  visibility: string | null;
};

export default function CollaboratorInviteClient({
  token,
}: {
  token: string;
}) {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  const redirectUrl = `/invite/collaborator/${token}`;

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/collaborator-invites/${token}`);
    const data = (await res.json().catch(() => null)) as {
      invite?: InvitePreview;
      error?: string;
    } | null;
    if (!res.ok || !data?.invite) {
      setError(data?.error ?? `Invite not found (${res.status})`);
      setInvite(null);
      setLoading(false);
      return;
    }
    setInvite(data.invite);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onAccept() {
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch(`/api/collaborator-invites/${token}`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => null)) as {
        sessionId?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.sessionId) {
        throw new Error(data?.error ?? `Accept failed (${res.status})`);
      }
      router.replace(`/sessions/${data.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accept failed");
      setAccepting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6">
      <p className="text-sm font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
        External collaborator
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        Session invite
      </h1>

      {loading ? (
        <p className="mt-4 text-sm text-[var(--muted-foreground)]">Loading invite…</p>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-md border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">
          {error}
        </p>
      ) : null}

      {invite ? (
        <section className="mt-6 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                Session
              </dt>
              <dd className="mt-0.5 font-medium">
                {invite.sessionTitle ?? invite.sessionId.slice(0, 8)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                Invited email
              </dt>
              <dd className="mt-0.5 font-mono">{invite.email}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                Role
              </dt>
              <dd className="mt-0.5">{invite.role}</dd>
            </div>
            {invite.externalOrgName ? (
              <div>
                <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                  Your org
                </dt>
                <dd className="mt-0.5">{invite.externalOrgName}</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                Expires
              </dt>
              <dd className="mt-0.5 text-[var(--muted-foreground)]">
                {new Date(invite.expiresAt).toLocaleString()}
                {invite.expired ? " (expired)" : ""}
                {invite.accepted ? " · already accepted" : ""}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {!isLoaded ? (
              <p className="text-sm text-[var(--muted-foreground)]">Checking sign-in…</p>
            ) : !isSignedIn ? (
              <Link
                href={`/sign-in?redirect_url=${encodeURIComponent(redirectUrl)}`}
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-[var(--background)]"
              >
                Sign in to accept
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => void onAccept()}
                disabled={accepting || invite.expired}
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-[var(--background)] disabled:opacity-60"
              >
                {accepting ? "Accepting…" : "Accept invite"}
              </button>
            )}
            <Link
              href="/sessions"
              className="text-sm text-[var(--muted-foreground)] hover:underline"
            >
              Cancel
            </Link>
          </div>
        </section>
      ) : null}
    </main>
  );
}
