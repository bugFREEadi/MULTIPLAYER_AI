"use client";

import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  Status,
  StatusIndicator,
  StatusLabel,
} from "@/components/ui/status";
import type { SectionId } from "@/lib/section-accents";

const NAV: Array<{
  href: string;
  label: string;
  section: SectionId;
  match?: (p: string) => boolean;
}> = [
  {
    href: "/sessions",
    label: "Sessions",
    section: "sessions",
    match: (p) => p === "/sessions" || p.startsWith("/sessions/"),
  },
  { href: "/settings/analytics", label: "Analytics", section: "analytics" },
  { href: "/settings/patterns", label: "Patterns", section: "patterns" },
  { href: "/settings/agents", label: "Agents", section: "agents" },
  { href: "/settings/memory", label: "Memory", section: "memory" },
  { href: "/settings/tools", label: "Tools", section: "tools" },
  { href: "/settings/budget", label: "Budget", section: "budget" },
  { href: "/settings/policies", label: "Policies", section: "policies" },
  {
    href: "/settings/session-types",
    label: "Session types",
    section: "session-types",
  },
  { href: "/settings/team", label: "Team", section: "team" },
];

function navActive(
  pathname: string,
  href: string,
  match?: (p: string) => boolean
) {
  if (match) return match(pathname);
  return pathname === href || pathname.startsWith(href + "/");
}

/** Shared Slack-style shell: left sidebar + main content. Visual only. */
export function AppShell({
  children,
  headerRight,
}: {
  children: ReactNode;
  headerRight?: ReactNode;
}) {
  const pathname = usePathname() || "";

  return (
    <div className="flex h-screen min-h-0 bg-[var(--background)] text-[var(--foreground)]">
      <aside
        data-testid="app-sidebar"
        className="flex w-[220px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--sidebar)]"
      >
        <div className="flex h-14 items-center gap-2 border-b border-[var(--border-subtle)] px-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent-pink)] text-xs font-semibold text-white">
            M
          </span>
          <Link
            href="/sessions"
            className="text-page-title text-base tracking-tight"
          >
            Multiplayer
          </Link>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3">
          {NAV.map((item) => {
            const active = navActive(pathname, item.href, item.match);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-section={item.section}
                data-active={active ? "true" : undefined}
                data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                className={`rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-[var(--accent-pink)] text-white"
                    : "text-[var(--muted-foreground)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-3 py-3">
          <span className="text-meta">Account</span>
          <UserButton />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {headerRight ? (
          <div className="flex h-14 shrink-0 items-center justify-end gap-2 border-b border-[var(--border-subtle)] bg-[var(--background)] px-4">
            {headerRight}
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

export function StatusDot({
  tone,
  label,
}: {
  tone: "ok" | "warn" | "danger" | "info" | "muted" | "live";
  label: string;
}) {
  const variant =
    tone === "live"
      ? "live"
      : tone === "ok"
        ? "success"
        : tone === "warn"
          ? "warning"
          : tone === "danger"
            ? "error"
            : tone === "info"
              ? "info"
              : "default";

  return (
    <Status variant={variant}>
      <StatusIndicator pulse={tone === "live" || tone === "ok"} />
      <StatusLabel>{label}</StatusLabel>
    </Status>
  );
}

export function RoleBadge({ role, label }: { role: string; label?: string }) {
  const map: Record<string, string> = {
    owner: "bg-[var(--role-owner-bg)] text-[var(--role-owner-fg)]",
    pilot: "bg-[var(--role-pilot-bg)] text-[var(--role-pilot-fg)]",
    co_pilot:
      "bg-[var(--role-copilot-bg)] text-[var(--role-copilot-fg)] ring-1 ring-[var(--accent-pink)]/40",
    reviewer:
      "bg-[var(--role-reviewer-bg)] text-[var(--role-reviewer-fg)] ring-1 ring-[var(--accent-cream-border)]",
    observer:
      "bg-[var(--role-observer-bg)] text-[var(--role-observer-fg)] ring-1 ring-[var(--border)]",
    auditor:
      "bg-[var(--role-auditor-bg)] text-[var(--role-auditor-fg)] ring-1 ring-[var(--danger-border)]",
  };
  const cls =
    map[role] ??
    "bg-[var(--surface-2)] text-[var(--muted-foreground)] border border-[var(--border)]";
  return (
    <span
      className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-medium capitalize tracking-normal ${cls}`}
    >
      {label ?? role.replaceAll("_", " ")}
    </span>
  );
}
