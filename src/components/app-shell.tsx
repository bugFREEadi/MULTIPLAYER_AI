"use client";

import {
  Bot,
  Brain,
  ChartColumn,
  LayoutTemplate,
  MessagesSquare,
  ShieldCheck,
  Users,
  Wallet,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { UserAccountMenu } from "@/components/user-account-menu";
import { WorkspaceSwitcher } from "@/components/workspace-switcher";
import {
  Status,
  StatusIndicator,
  StatusLabel,
} from "@/components/ui/status";
import type { SectionId } from "@/lib/section-accents";

type NavItem = {
  href: string;
  label: string;
  section: SectionId;
  icon: LucideIcon;
  match?: (p: string) => boolean;
};

const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Workspace",
    items: [
      {
        href: "/sessions",
        label: "Sessions",
        section: "sessions",
        icon: MessagesSquare,
        match: (p) => p === "/sessions" || p.startsWith("/sessions/"),
      },
      {
        href: "/settings/analytics",
        label: "Analytics",
        section: "analytics",
        icon: ChartColumn,
      },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/settings/agents", label: "Agents", section: "agents", icon: Bot },
      {
        href: "/settings/patterns",
        label: "Patterns",
        section: "patterns",
        icon: Workflow,
      },
      { href: "/settings/memory", label: "Memory", section: "memory", icon: Brain },
      { href: "/settings/tools", label: "Tools", section: "tools", icon: Wrench },
    ],
  },
  {
    label: "Governance",
    items: [
      {
        href: "/settings/policies",
        label: "Policies",
        section: "policies",
        icon: ShieldCheck,
      },
      { href: "/settings/budget", label: "Budget", section: "budget", icon: Wallet },
    ],
  },
  {
    label: "Configuration",
    items: [
      {
        href: "/settings/session-types",
        label: "Session types",
        section: "session-types",
        icon: LayoutTemplate,
      },
      {
        href: "/settings/organization",
        label: "Team settings",
        section: "organization",
        icon: Users,
      },
    ],
  },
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

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "PageDown" && e.key !== "PageUp" && e.key !== " ") return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, button, a, [contenteditable='true']"
        )
      ) {
        return;
      }
      const main = document.getElementById("app-main");
      if (!main) return;
      let nested: HTMLElement | null = target;
      while (nested && nested !== main) {
        const oy = getComputedStyle(nested).overflowY;
        if (
          (oy === "auto" || oy === "scroll") &&
          nested.scrollHeight > nested.clientHeight + 1
        ) {
          return;
        }
        nested = nested.parentElement;
      }
      e.preventDefault();
      const delta =
        e.key === "PageUp" ? -main.clientHeight * 0.85 : main.clientHeight * 0.85;
      main.scrollBy({ top: delta, behavior: "smooth" });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-screen min-h-0 overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <aside
        data-testid="app-sidebar"
        className="flex w-[244px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--sidebar)]"
      >
        <div className="flex h-16 shrink-0 items-center px-5">
          <Link
            href="/sessions"
            className="flex items-center gap-2.5 rounded-[var(--radius)] text-[15px] font-semibold tracking-[-0.01em] text-[var(--foreground)]"
          >
            <span className="flex size-7 items-center justify-center rounded-[5px] bg-[var(--accent)] text-[12px] font-bold text-white shadow-[inset_0_-1px_0_rgba(0,0,0,0.12)]">
              M
            </span>
            Multiplayer AI
          </Link>
        </div>
        <WorkspaceSwitcher />
        <nav
          aria-label="Primary"
          className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 pt-2 pb-4"
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="sidebar-group-label">{group.label}</p>
              <ul className="mt-1.5 flex flex-col gap-1">
                {group.items.map((item) => {
                  const active = navActive(pathname, item.href, item.match);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        data-section={item.section}
                        data-active={active ? "true" : undefined}
                        aria-current={active ? "page" : undefined}
                        data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                        className="sidebar-link"
                      >
                        <Icon
                          aria-hidden
                          className="sidebar-link-icon"
                          strokeWidth={1.75}
                        />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="shrink-0 border-t border-[var(--border-subtle)] p-3">
          <UserAccountMenu />
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {headerRight ? (
          <div className="flex h-16 shrink-0 items-center justify-end gap-2 border-b border-[var(--border-subtle)] bg-[var(--background)] px-6">
            {headerRight}
          </div>
        ) : null}
        <div
          id="app-main"
          className="min-h-0 flex-1 overflow-y-auto"
        >
          {children}
        </div>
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
      "bg-[var(--role-copilot-bg)] text-[var(--role-copilot-fg)] ring-1 ring-[var(--accent)]/30",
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
