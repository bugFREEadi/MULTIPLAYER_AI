"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import { ArrowUpRight, LogOut, Shield, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { clearComposerDraftsForSignedInUser } from "@/lib/composer-draft";
import { clearPaletteRecents } from "@/lib/palette-recents";
import { Button } from "@/components/ui/button";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : ""))
    .toUpperCase();
}

export default function SettingsClient() {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const [signingOut, setSigningOut] = useState(false);

  const name =
    user?.fullName?.trim() || user?.username || user?.firstName || "Account";
  const email = user?.primaryEmailAddress?.emailAddress ?? "";

  async function onSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      clearPaletteRecents(user?.id);
      await clearComposerDraftsForSignedInUser();
      await signOut({ redirectUrl: "/sign-in" });
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="settings">
        <PageHeader
          section="settings"
          title="Settings"
          description="Your profile and account security. Sign-in and password changes are managed by Clerk."
        />

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="px-6 pt-6 pb-5">
            <p className="text-section-label">Profile</p>
            <h2 className="app-card-title mt-1.5">Your account</h2>
            <p className="app-card-description">
              Name and email come from Clerk. Update them in Manage account.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] px-6 py-5">
            {isLoaded && user?.hasImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.imageUrl}
                alt=""
                className="size-14 shrink-0 rounded-full object-cover ring-1 ring-[var(--border-subtle)]"
              />
            ) : (
              <span
                aria-hidden
                className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[15px] font-semibold tracking-wide text-white"
              >
                {isLoaded ? initials(name) : ""}
              </span>
            )}
            <div className="min-w-0 flex-1">
              {isLoaded ? (
                <>
                  <p className="truncate text-base font-semibold text-[var(--foreground)]">
                    {name}
                  </p>
                  {email ? (
                    <p
                      className="mt-0.5 truncate text-[13px] text-[var(--text-tertiary)]"
                      title={email}
                    >
                      {email}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-xs text-[var(--text-tertiary)]">
                    Managed via Clerk
                  </p>
                </>
              ) : (
                <>
                  <span className="block h-4 w-36 animate-pulse rounded-sm bg-[var(--surface-2)]" />
                  <span className="mt-2 block h-3 w-48 animate-pulse rounded-sm bg-[var(--surface-2)]" />
                </>
              )}
            </div>
            <Link
              href="/settings/account"
              data-testid="manage-account"
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-[var(--accent)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--mp-accent-hover)]"
            >
              <UserRound className="size-4" aria-hidden />
              Manage account
              <ArrowUpRight className="size-3.5 opacity-80" aria-hidden />
            </Link>
          </div>
        </section>

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="px-6 pt-6 pb-5">
            <p className="text-section-label">Workspace</p>
            <h2 className="app-card-title mt-1.5">Organization</h2>
            <p className="app-card-description">
              Rename your workspace, manage Team members, invites, and ownership.
            </p>
          </div>
          <div className="border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
            <Link
              href="/settings/team"
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              Organization settings
              <ArrowUpRight className="size-3.5 opacity-80" aria-hidden />
            </Link>
          </div>
        </section>

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="px-6 pt-6 pb-5">
            <p className="text-section-label">Security</p>
            <h2 className="app-card-title mt-1.5">Authentication</h2>
            <p className="app-card-description">
              Passwords, connected accounts, and two-factor options are handled
              by Clerk. Open Manage account to change them.
            </p>
          </div>
          <div className="border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
            <Link
              href="/settings/account"
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              <Shield className="size-3.5 text-[var(--text-tertiary)]" aria-hidden />
              Manage security
            </Link>
          </div>
        </section>

        <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
          <div className="px-6 pt-6 pb-5">
            <p className="text-section-label">Session</p>
            <h2 className="app-card-title mt-1.5">Sign out</h2>
            <p className="app-card-description">
              Ends your Clerk session on this device. You will need to sign in
              again to open Sessions or Settings.
            </p>
          </div>
          <div className="border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
            <Button
              type="button"
              variant="outline"
              data-testid="settings-sign-out"
              disabled={signingOut}
              onClick={() => void onSignOut()}
              className="h-9 gap-1.5 rounded-[var(--radius)] border-[var(--danger-border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
            >
              <LogOut className="size-3.5" aria-hidden />
              {signingOut ? "Signing out…" : "Sign out"}
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
