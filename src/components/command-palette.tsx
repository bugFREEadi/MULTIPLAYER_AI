"use client";

import { defaultFilter } from "cmdk";
import { Clock, MessagesSquare, Search, type LucideIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";

export type PalettePage = {
  href: string;
  label: string;
  group: string;
  icon: LucideIcon;
};

type PaletteSession = {
  id: string;
  title: string | null;
  status: string;
  createdAt: string | null;
  access?: { lastActivity: string | null } | null;
};

type RecentEntry = { href: string; at: number };

const RECENT_LIMIT = 10;
const RECENT_SHOWN = 5;
const SESSION_PATH = /^\/sessions\/([0-9a-f-]{36})$/i;

function recentKey(userId: string) {
  return `mp-recent-items:${userId}`;
}

function readRecents(userId: string): RecentEntry[] {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(recentKey(userId)) ?? "[]"
    ) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is RecentEntry =>
        typeof r?.href === "string" && typeof r?.at === "number"
    );
  } catch {
    return [];
  }
}

function sessionTitle(s: PaletteSession) {
  return s.title?.trim() || "Untitled session";
}

function sessionSortKey(s: PaletteSession) {
  const raw = s.access?.lastActivity ?? s.createdAt;
  const t = raw ? new Date(raw).getTime() : 0;
  return Number.isNaN(t) ? 0 : t;
}

/** Ranks on the visible label and hints only, never on the internal item id. */
function filterByKeywords(_value: string, search: string, keywords?: string[]) {
  return defaultFilter((keywords ?? []).join(" "), search);
}

function subscribeNothing() {
  return () => {};
}

function useIsMac() {
  return useSyncExternalStore(
    subscribeNothing,
    () => /Mac|iPhone|iPad/.test(navigator.userAgent),
    () => true
  );
}

/** Cmd/Ctrl+K quick-jump to sessions, settings pages, and recent items. */
export function CommandPalette({
  pages,
  userId,
}: {
  pages: PalettePage[];
  userId: string;
}) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const isMac = useIsMac();

  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState<PaletteSession[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  /** Keep the top item highlighted while results stream in, until the user acts. */
  const [pinnedToTop, setPinnedToTop] = useState(true);
  const loadSeq = useRef(0);

  const pageByHref = useMemo(
    () => new Map(pages.map((p) => [p.href, p] as const)),
    [pages]
  );

  useEffect(() => {
    const tracked =
      SESSION_PATH.test(pathname) || pageByHref.has(pathname) ? pathname : null;
    if (!tracked) return;
    const next = [
      { href: tracked, at: Date.now() },
      ...readRecents(userId).filter((r) => r.href !== tracked),
    ].slice(0, RECENT_LIMIT);
    window.localStorage.setItem(recentKey(userId), JSON.stringify(next));
  }, [pathname, pageByHref, userId]);

  const loadSessions = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const res = await fetch("/api/sessions", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { sessions?: PaletteSession[] };
      if (seq !== loadSeq.current) return;
      setSessions(data.sessions ?? []);
      setLoadError(false);
    } catch {
      if (seq !== loadSeq.current) return;
      setLoadError(true);
    }
  }, []);

  const openPalette = useCallback(() => {
    setSearch("");
    setPinnedToTop(true);
    setOpen(true);
    void loadSessions();
  }, [loadSessions]);

  const recents = useMemo(
    () => (open ? readRecents(userId) : []),
    [open, userId]
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (open) setOpen(false);
      else openPalette();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, openPalette]);

  const sortedSessions = useMemo(
    () =>
      [...(sessions ?? [])].sort((a, b) => sessionSortKey(b) - sessionSortKey(a)),
    [sessions]
  );

  const sessionById = useMemo(
    () => new Map((sessions ?? []).map((s) => [s.id, s] as const)),
    [sessions]
  );

  const recentItems = useMemo(() => {
    const items: Array<{
      href: string;
      label: string;
      hint: string;
      icon: LucideIcon;
    }> = [];
    for (const r of recents) {
      if (r.href === pathname) continue;
      const sessionId = SESSION_PATH.exec(r.href)?.[1];
      if (sessionId) {
        const s = sessionById.get(sessionId);
        if (!s) continue;
        items.push({
          href: `/sessions/${s.id}`,
          label: sessionTitle(s),
          hint: "Session",
          icon: MessagesSquare,
        });
      } else {
        const page = pageByHref.get(r.href);
        if (!page) continue;
        items.push({
          href: page.href,
          label: page.label,
          hint: page.group,
          icon: page.icon,
        });
      }
      if (items.length >= RECENT_SHOWN) break;
    }
    return items;
  }, [recents, pathname, sessionById, pageByHref]);

  const topValue = recentItems[0]
    ? `recent:${recentItems[0].href}`
    : sortedSessions[0]
      ? `session:${sortedSessions[0].id}`
      : pages[0]
        ? `page:${pages[0].href}`
        : "";

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router]
  );

  return (
    <>
      <div className="px-3 pb-1">
        <button
          type="button"
          data-testid="command-palette-trigger"
          onClick={openPalette}
          className="flex h-8 w-full items-center gap-2 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 text-left text-[13px] text-[var(--muted-foreground)] transition-colors hover:border-[var(--border)] hover:text-[var(--foreground)]"
        >
          <Search aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
          <span className="flex-1 truncate">Jump to…</span>
          <kbd className="font-sans text-[11px] tracking-wide text-[var(--muted-foreground)]">
            {isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        </button>
      </div>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Jump to"
        description="Search sessions, settings pages, and recent items"
        className="sm:max-w-lg"
      >
        <Command
          filter={filterByKeywords}
          value={pinnedToTop ? topValue : selected}
          onValueChange={setSelected}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") setPinnedToTop(false);
          }}
          data-testid="command-palette"
        >
          <CommandInput
            value={search}
            onValueChange={(next) => {
              setSearch(next);
              setPinnedToTop(false);
            }}
            placeholder="Jump to a session, settings page, or recent item…"
            data-testid="command-palette-input"
          />
          <CommandList
            className="max-h-[min(60vh,420px)]"
            onPointerMove={() => setPinnedToTop(false)}
          >
            <CommandEmpty>No matches.</CommandEmpty>

            {recentItems.length > 0 ? (
              <>
                <CommandGroup heading="Recent">
                  {recentItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <CommandItem
                        key={`recent:${item.href}`}
                        value={`recent:${item.href}`}
                        keywords={[item.label, item.hint]}
                        onSelect={() => go(item.href)}
                        data-testid="command-palette-recent"
                      >
                        <Clock aria-hidden className="text-[var(--muted-foreground)]" />
                        <span className="truncate">{item.label}</span>
                        <CommandShortcut className="flex items-center gap-1 tracking-normal">
                          <Icon aria-hidden className="size-3" />
                          {item.hint}
                        </CommandShortcut>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
                <CommandSeparator />
              </>
            ) : null}

            <CommandGroup heading="Sessions">
              {sessions === null && !loadError ? (
                <p className="px-2 py-1.5 text-sm text-[var(--muted-foreground)]">
                  Loading sessions…
                </p>
              ) : null}
              {loadError && sessions === null ? (
                <p className="px-2 py-1.5 text-sm text-[var(--muted-foreground)]">
                  Sessions could not load. Close and reopen to retry.
                </p>
              ) : null}
              {sortedSessions.map((s) => (
                <CommandItem
                  key={`session:${s.id}`}
                  value={`session:${s.id}`}
                  keywords={[sessionTitle(s)]}
                  onSelect={() => go(`/sessions/${s.id}`)}
                  data-testid="command-palette-session"
                >
                  <MessagesSquare aria-hidden className="text-[var(--muted-foreground)]" />
                  <span className="truncate">{sessionTitle(s)}</span>
                  <CommandShortcut className="capitalize tracking-normal">
                    {s.status.replaceAll("_", " ")}
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>

            <CommandSeparator />

            <CommandGroup heading="Pages">
              {pages.map((page) => {
                const Icon = page.icon;
                return (
                  <CommandItem
                    key={`page:${page.href}`}
                    value={`page:${page.href}`}
                    keywords={[page.label, page.group]}
                    onSelect={() => go(page.href)}
                    data-testid="command-palette-page"
                  >
                    <Icon aria-hidden className="text-[var(--muted-foreground)]" />
                    <span>{page.label}</span>
                    <CommandShortcut className="tracking-normal">
                      {page.group}
                    </CommandShortcut>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
