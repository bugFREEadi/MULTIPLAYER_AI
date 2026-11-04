"use client";

import {
  Bot,
  Brain,
  ChartColumn,
  Inbox,
  MessageCircleQuestion,
  CircleHelp,
  CircleUser,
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
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  CommandPalette,
  type PalettePage,
} from "@/components/command-palette";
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
        href: "/activity",
        label: "Activity",
        section: "sessions",
        icon: Inbox,
        match: (p) => p === "/activity" || p.startsWith("/activity/"),
      },
      {
        href: "/ask",
        label: "Ask",
        section: "sessions",
        icon: MessageCircleQuestion,
        match: (p) => p === "/ask" || p.startsWith("/ask/"),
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
        href: "/settings/team",
        label: "Team settings",
        section: "team",
        icon: Users,
      },
    ],
  },
];

const PALETTE_PAGES: PalettePage[] = [
  ...NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => ({
      href: item.href,
      label: item.label,
      group: group.label,
      icon: item.icon,
    }))
  ),
  {
    href: "/settings/account",
    label: "Account settings",
    group: "Account",
    icon: CircleUser,
  },
  { href: "/help/roles", label: "Roles help", group: "Help", icon: CircleHelp },
];

const SIDEBAR_DEFAULT = 244;
const SIDEBAR_MIN = 200;
const SIDEBAR_MAX = 420;
const SIDEBAR_KEY = "mp-sidebar-width";

function clampSidebar(width: number) {
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(width)));
}

const ACTIVITY_POLL_MS = 30000;

/** Sidebar badge for /activity. Counts only; rows load on the page. */
function useActivityCount(pathname: string) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/activity?summary=1", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { counts?: { total?: number } };
        if (!cancelled) setCount(data.counts?.total ?? 0);
      } catch {
        // Keep the last known count on a transient network error.
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), ACTIVITY_POLL_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
    // Re-fetch on navigation so a resolved item drops the badge promptly.
  }, [pathname]);
  return count;
}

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
  userId,
}: {
  children: ReactNode;
  headerRight?: ReactNode;
  /** Clerk user id; scopes per-user browser state such as recent items. */
  userId: string;
}) {
  const pathname = usePathname() || "";
  const activityCount = useActivityCount(pathname);
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT);
  const [sidebarDragging, setSidebarDragging] = useState(false);
  const sidebarReady = useRef(false);

  useEffect(() => {
    const stored = Number(window.localStorage.getItem(SIDEBAR_KEY));
    if (Number.isFinite(stored) && stored > 0) {
      setSidebarWidth(clampSidebar(stored));
    }
    sidebarReady.current = true;
  }, []);

  useEffect(() => {
    if (!sidebarReady.current) return;
    window.localStorage.setItem(SIDEBAR_KEY, String(sidebarWidth));
  }, [sidebarWidth]);

  function onResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    setSidebarDragging(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    function onMove(moveEvent: PointerEvent) {
      setSidebarWidth(clampSidebar(startWidth + moveEvent.clientX - startX));
    }
    function onUp(upEvent: PointerEvent) {
      setSidebarDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      if (handle.hasPointerCapture(upEvent.pointerId)) {
        handle.releasePointerCapture(upEvent.pointerId);
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function onResizeKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setSidebarWidth((width) => clampSidebar(width - 16));
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setSidebarWidth((width) => clampSidebar(width + 16));
    }
    if (event.key === "Home") {
      event.preventDefault();
      setSidebarWidth(SIDEBAR_MIN);
    }
    if (event.key === "End") {
      event.preventDefault();
      setSidebarWidth(SIDEBAR_MAX);
    }
  }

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
        style={{ width: sidebarWidth }}
        className="flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--sidebar)]"
      >
        <div className="flex h-16 shrink-0 items-center px-5">
          <Link
            href="/sessions"
            className="flex items-center gap-2.5 rounded-[var(--radius)] text-[16px] font-semibold tracking-[-0.015em] text-[var(--foreground)]"
          >
            <span className="flex size-7 items-center justify-center rounded-[5px] bg-[var(--accent)] text-[12px] font-bold text-white shadow-[inset_0_-1px_0_rgba(0,0,0,0.12)]">
              M
            </span>
            Multiplayer AI
          </Link>
        </div>
        <WorkspaceSwitcher />
        <CommandPalette pages={PALETTE_PAGES} userId={userId} />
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
                        {item.href === "/activity" && activityCount ? (
                          <span
                            data-testid="nav-activity-count"
                            className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-semibold leading-5 text-white"
                          >
                            {activityCount > 99 ? "99+" : activityCount}
                          </span>
                        ) : null}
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

      <div className="relative z-40 w-0 shrink-0 self-stretch">
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={SIDEBAR_MIN}
          aria-valuemax={SIDEBAR_MAX}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          data-testid="sidebar-resize"
          data-dragging={sidebarDragging ? "true" : undefined}
          onPointerDown={onResizePointerDown}
          onDoubleClick={() => setSidebarWidth(SIDEBAR_DEFAULT)}
          onKeyDown={onResizeKeyDown}
          className="group absolute inset-y-0 left-0 flex w-6 -translate-x-1/2 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none"
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent group-hover:bg-[#141414]/30 group-data-[dragging=true]:bg-[#E85D33]"
          />
          <span
            aria-hidden
            className="pointer-events-none h-11 w-1.5 rounded-full border border-[#d4cfc4] bg-[#FBFAF7] shadow-[0_1px_2px_rgba(20,20,20,0.08)] group-hover:border-[#141414]/35 group-data-[dragging=true]:border-[#E85D33] group-data-[dragging=true]:bg-[#E85D33]"
          />
        </div>
      </div>

      <div className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col">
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
