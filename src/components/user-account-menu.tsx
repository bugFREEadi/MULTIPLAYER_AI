"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import {
  ChevronsUpDown,
  HelpCircle,
  LogOut,
  MessagesSquare,
  Settings,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { clearComposerDraftsForSignedInUser } from "@/lib/composer-draft";
import { clearPaletteRecents } from "@/lib/palette-recents";
import { cn } from "@/lib/utils";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : ""))
    .toUpperCase();
}

function AccountAvatar({
  name,
  imageUrl,
  hasImage,
  size = "md",
}: {
  name: string;
  imageUrl?: string;
  hasImage?: boolean;
  size?: "md" | "lg";
}) {
  const dim = size === "lg" ? "size-10" : "size-8";
  if (hasImage && imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt=""
        className={cn(
          dim,
          "shrink-0 rounded-full object-cover ring-1 ring-[var(--border-subtle)]"
        )}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        dim,
        "flex shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-semibold tracking-wide text-white",
        size === "lg" && "text-[13px]"
      )}
    >
      {initials(name)}
    </span>
  );
}

/**
 * Authenticated shell account menu — identity from Clerk, sign-out via Clerk.
 * Replaces the previous invisible UserButton overlay (clicks never reached it).
 */
export function UserAccountMenu() {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
  const [open, setOpen] = useState(false);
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
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        data-testid="account-switcher"
        disabled={!isLoaded}
        className={cn(
          "group flex w-full items-center gap-2.5 rounded-[var(--radius-card)] px-2 py-2 text-left transition-colors",
          "hover:bg-[var(--sidebar-hover)]",
          "focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]",
          "data-popup-open:bg-[var(--sidebar-hover)]"
        )}
      >
        {isLoaded ? (
          <AccountAvatar
            name={name}
            imageUrl={user?.imageUrl}
            hasImage={user?.hasImage}
          />
        ) : (
          <span className="size-8 shrink-0 animate-pulse rounded-full bg-[var(--surface-hover)]" />
        )}
        <span className="min-w-0 flex-1 leading-tight">
          {isLoaded ? (
            <>
              <span className="block truncate text-[13px] font-medium text-[var(--foreground)]">
                {name}
              </span>
              {email ? (
                <span className="block truncate text-[11.5px] text-[var(--text-tertiary)]">
                  {email}
                </span>
              ) : null}
            </>
          ) : (
            <>
              <span className="block h-3 w-24 animate-pulse rounded-sm bg-[var(--surface-hover)]" />
              <span className="mt-1.5 block h-2.5 w-32 animate-pulse rounded-sm bg-[var(--surface-hover)]" />
            </>
          )}
        </span>
        <ChevronsUpDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-hover:text-[var(--foreground)]",
            open && "text-[var(--foreground)]"
          )}
          strokeWidth={1.75}
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        data-testid="account-menu"
        side="top"
        align="start"
        sideOffset={8}
        className={cn(
          "w-64 min-w-56 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] p-1.5 text-[var(--foreground)] shadow-[0_1px_2px_rgba(20,20,20,0.04),0_8px_24px_rgba(20,20,20,0.08)] ring-0",
          "[&_[data-slot=dropdown-menu-item]]:rounded-[var(--radius)]",
          "[&_[data-slot=dropdown-menu-item]]:px-2.5",
          "[&_[data-slot=dropdown-menu-item]]:py-2",
          "[&_[data-slot=dropdown-menu-item]]:text-[13.5px]",
          "[&_[data-slot=dropdown-menu-item]]:focus:bg-[var(--surface-2)]",
          "[&_[data-slot=dropdown-menu-item]]:focus:text-[var(--foreground)]"
        )}
      >
        <div className="flex items-start gap-2.5 px-2.5 py-2.5">
          <AccountAvatar
            name={name}
            imageUrl={user?.imageUrl}
            hasImage={user?.hasImage}
            size="lg"
          />
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="truncate text-[13.5px] font-semibold text-[var(--foreground)]">
              {name}
            </p>
            {email ? (
              <p
                className="mt-0.5 break-all text-[12px] leading-snug text-[var(--text-tertiary)]"
                title={email}
              >
                {email}
              </p>
            ) : null}
          </div>
        </div>

        <DropdownMenuSeparator className="mx-1 bg-[var(--border-subtle)]" />

        <DropdownMenuItem
          data-testid="account-menu-settings"
          onClick={() => router.push("/settings")}
        >
          <Settings className="size-4 text-[var(--text-tertiary)]" aria-hidden />
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="account-menu-organization"
          onClick={() => router.push("/settings/team")}
        >
          <Settings className="size-4 text-[var(--text-tertiary)]" aria-hidden />
          Team settings
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="account-menu-account"
          onClick={() => router.push("/settings/account")}
        >
          <UserRound
            className="size-4 text-[var(--text-tertiary)]"
            aria-hidden
          />
          Account
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="account-menu-sessions"
          onClick={() => router.push("/sessions")}
        >
          <MessagesSquare
            className="size-4 text-[var(--text-tertiary)]"
            aria-hidden
          />
          Sessions
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="account-menu-contact"
          onClick={() => router.push("/contact")}
        >
          <HelpCircle
            className="size-4 text-[var(--text-tertiary)]"
            aria-hidden
          />
          Contact
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="account-menu-roles-help"
          onClick={() => router.push("/help/roles")}
        >
          <HelpCircle
            className="size-4 text-[var(--text-tertiary)]"
            aria-hidden
          />
          Roles &amp; permissions
        </DropdownMenuItem>

        <DropdownMenuSeparator className="mx-1 bg-[var(--border-subtle)]" />

        <DropdownMenuItem
          data-testid="account-menu-sign-out"
          variant="destructive"
          disabled={signingOut}
          onClick={() => void onSignOut()}
          className="text-[var(--danger)] focus:bg-[var(--danger-bg)] focus:text-[var(--danger)]"
        >
          <LogOut className="size-4" aria-hidden />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
