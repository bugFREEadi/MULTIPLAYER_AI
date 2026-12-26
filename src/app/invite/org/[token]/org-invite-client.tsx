"use client";

import { useAuth, useClerk, useUser } from "@clerk/nextjs";
import { clearComposerDraftsForSignedInUser } from "@/lib/composer-draft";
import { clearPaletteRecents } from "@/lib/palette-recents";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

type InvitePreview = {
  email: string;
  orgName: string;
  orgId: string;
  expiresAt: string;
  expired: boolean;
  accepted: boolean;
};

type AcceptError = {
  code?: string;
  error?: string;
  details?: {
    inviteEmail?: string;
    signedInEmail?: string | null;
    orgName?: string;
  };
};

export default function OrgInviteClient({ token }: { token: string }) {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<AcceptError | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const redirectUrl = `/invite/org/${token}`;

  const signedInEmail = useMemo(() => {
    const primary =
      user?.primaryEmailAddress?.emailAddress ??
      user?.emailAddresses?.[0]?.emailAddress ??
      null;
    return primary?.trim().toLowerCase() ?? null;
  }, [user]);

  const wrongAccount = Boolean(
    isSignedIn &&
      invite &&
      !invite.expired &&
      !invite.accepted &&
      signedInEmail &&
      signedInEmail !== invite.email
  );

  const load = useCallback(async () => {
    setError(null);
    setAcceptError(null);
    const res = await fetch(`/api/org-invites/${token}`);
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

  // Soft success: already accepted by this user (or already in org).
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !invite?.accepted || loading) return;
    let cancelled = false;
    void (async () => {
      setAccepting(true);
      try {
        const res = await fetch(`/api/org-invites/${token}`, { method: "POST" });
        const data = (await res.json().catch(() => null)) as {
          orgId?: string;
          alreadyAccepted?: boolean;
          code?: string;
        } | null;
        if (cancelled) return;
        if (res.ok && data?.orgId) {
          router.replace("/sessions");
          return;
        }
        // Accepted by someone else — stay on friendly state below.
        if (data?.code === "INVITE_ALREADY_ACCEPTED") {
          setAcceptError({
            code: data.code,
            error: "This invite was already accepted by another account.",
          });
        }
      } finally {
        if (!cancelled) setAccepting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, invite?.accepted, loading, token, router]);

  async function onAccept() {
    setAccepting(true);
    setError(null);
    setAcceptError(null);
    try {
      const res = await fetch(`/api/org-invites/${token}`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => null)) as {
        orgId?: string;
        alreadyAccepted?: boolean;
        error?: string;
        code?: string;
        details?: AcceptError["details"];
      } | null;
      if (res.ok && data?.orgId) {
        router.replace("/sessions");
        return;
      }
      setAcceptError({
        code: data?.code,
        error: data?.error ?? `Accept failed (${res.status})`,
        details: data?.details,
      });
      setAccepting(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accept failed");
      setAccepting(false);
    }
  }

  async function onSignOutForInvite() {
    setSigningOut(true);
    try {
      clearPaletteRecents(user?.id);
      await clearComposerDraftsForSignedInUser();
      await signOut({ redirectUrl });
    } catch {
      setSigningOut(false);
    }
  }

  const wrongEmailDetails = acceptError?.code === "WRONG_EMAIL"
    ? acceptError.details
    : wrongAccount && invite
      ? {
          inviteEmail: invite.email,
          signedInEmail,
          orgName: invite.orgName,
        }
      : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6">
      <p className="text-sm font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
        Organization
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        Team invite
      </h1>

      {loading ? (
        <p className="mt-4 text-sm text-[var(--muted-foreground)]">Loading invite…</p>
      ) : null}

      {error && !invite ? (
        <section className="mt-6 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          <h2 className="text-lg font-medium">Invite not found</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">
            This link is invalid or was removed. Ask your admin for a new invite
            from Settings → Team.
          </p>
          <Link
            href="/post-auth"
            className="mt-4 inline-block text-sm text-[var(--accent-pink)] hover:underline"
          >
            Continue
          </Link>
        </section>
      ) : null}

      {invite?.expired && !invite.accepted ? (
        <section className="mt-6 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          <h2 className="text-lg font-medium">This invite expired</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">
            The invite to <span className="text-[var(--foreground)]">{invite.orgName}</span>{" "}
            for <span className="font-mono text-[var(--foreground)]">{invite.email}</span>{" "}
            is no longer valid. Ask an admin to send a new link from{" "}
            <span className="text-[var(--foreground)]">Settings → Team</span>.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/post-auth"
              className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-[var(--background)]"
            >
              Continue to app
            </Link>
          </div>
        </section>
      ) : null}

      {invite && !invite.expired && (invite.accepted || acceptError?.code === "INVITE_ALREADY_ACCEPTED") ? (
        <section className="mt-6 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          {acceptError?.code === "INVITE_ALREADY_ACCEPTED" ? (
            <>
              <h2 className="text-lg font-medium">Invite already used</h2>
              <p className="mt-2 text-sm text-[var(--muted-foreground)]">
                This invite to {invite.orgName} was already accepted by another
                account. Ask an admin for a new link from Settings → Team if you
                still need access.
              </p>
            </>
          ) : (
            <>
              <h2 className="text-lg font-medium">You’re already in</h2>
              <p className="mt-2 text-sm text-[var(--muted-foreground)]">
                This invite to {invite.orgName} was already accepted
                {accepting ? " — taking you to sessions…" : "."}
              </p>
            </>
          )}
          <Link
            href="/sessions"
            className="mt-4 inline-block rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-[var(--background)]"
          >
            Go to sessions
          </Link>
        </section>
      ) : null}

      {wrongEmailDetails ? (
        <section className="mt-6 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          <h2 className="text-lg font-medium">Wrong account</h2>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">
            This invite is for{" "}
            <span className="font-mono text-[var(--foreground)]">
              {wrongEmailDetails.inviteEmail}
            </span>
            . You’re signed in as{" "}
            <span className="font-mono text-[var(--foreground)]">
              {wrongEmailDetails.signedInEmail || "unknown"}
            </span>
            .
          </p>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">
            Sign out, then sign in or create an account with the invited email.
            Your current organization will not be changed.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void onSignOutForInvite()}
              className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-[var(--background)] disabled:opacity-60"
            >
              {signingOut ? "Signing out…" : "Sign out to switch account"}
            </button>
            <Link
              href={`/sign-in?redirect_url=${encodeURIComponent(redirectUrl)}`}
              className="text-sm text-[var(--muted-foreground)] hover:underline"
            >
              Sign in with another account
            </Link>
          </div>
        </section>
      ) : null}

      {invite && !invite.expired && !invite.accepted && !wrongEmailDetails ? (
        <section className="mt-6 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                Organization
              </dt>
              <dd className="mt-0.5 font-medium">{invite.orgName}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                Invited email
              </dt>
              <dd className="mt-0.5 font-mono">{invite.email}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
                Expires
              </dt>
              <dd className="mt-0.5 text-[var(--muted-foreground)]">
                {new Date(invite.expiresAt).toLocaleString()}
              </dd>
            </div>
          </dl>

          <p className="mt-4 text-sm text-[var(--muted-foreground)]">
            Accepting joins this organization as a teammate (sets your org). For
            external freelancers on a single session, use a collaborator invite
            instead.
          </p>

          {acceptError && acceptError.code !== "WRONG_EMAIL" ? (
            <p className="mt-4 rounded-md border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">
              {acceptError.error}
            </p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {!isLoaded ? (
              <p className="text-sm text-[var(--muted-foreground)]">Checking sign-in…</p>
            ) : !isSignedIn ? (
              <>
                <Link
                  href={`/sign-in?redirect_url=${encodeURIComponent(redirectUrl)}`}
                  className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-[var(--background)]"
                >
                  Sign in to accept
                </Link>
                <Link
                  href={`/sign-up?redirect_url=${encodeURIComponent(redirectUrl)}`}
                  className="rounded-md border border-[var(--border)] px-4 py-2 text-sm"
                >
                  Sign up
                </Link>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void onAccept()}
                disabled={accepting}
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-[var(--background)] disabled:opacity-60"
              >
                {accepting ? "Accepting…" : "Accept invite"}
              </button>
            )}
            <Link
              href="/post-auth"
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
