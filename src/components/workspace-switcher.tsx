"use client";

import { Check, ChevronsUpDown, Loader2, Plus, Settings } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useToast } from "@/components/app-toast";
import { useSwitchWorkspace } from "@/hooks/use-switch-workspace";
import {
  formatTeamRole,
  personalSubline,
  teamSubline,
  workspaceDisplayName,
} from "@/lib/team-labels";
import { cn } from "@/lib/utils";

type WorkspaceItem = {
  orgId: string;
  name: string;
  kind: "personal" | "team";
  orgRole: string;
  memberCount: number;
  isActive: boolean;
};

function displayName(w: WorkspaceItem) {
  return workspaceDisplayName({ kind: w.kind, name: w.name });
}

function subline(w: WorkspaceItem) {
  if (w.kind === "personal") return personalSubline();
  return teamSubline({
    memberCount: w.memberCount,
    orgRole: w.orgRole,
  });
}

function Tile({ w }: { w: WorkspaceItem }) {
  if (w.kind === "personal") {
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-[6px] bg-[#141414] text-[10px] font-semibold text-[#F7F5F0]">
        Me
      </span>
    );
  }
  const letter = (w.name.trim()[0] || "T").toUpperCase();
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-[6px] bg-[#E85D33] text-[11px] font-semibold text-white">
      {letter}
    </span>
  );
}

/**
 * Sidebar workspace switcher — Personal / Teams.
 * Custom disclosure (not Base UI Menu) so clicks always fire and
 * body pointer-events never stick.
 */
export function WorkspaceSwitcher() {
  const router = useRouter();
  const { toast } = useToast();
  const { switchWorkspace, switchingId: hookSwitchingId } = useSwitchWorkspace();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/me/workspaces", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { workspaces?: WorkspaceItem[] };
      setWorkspaces(data.workspaces ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onChange = () => void load();
    window.addEventListener("workspace-changed", onChange);
    return () => window.removeEventListener("workspace-changed", onChange);
  }, [load]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const active = workspaces.find((w) => w.isActive) ?? workspaces[0];
  const personal = workspaces.filter((w) => w.kind === "personal");
  const teams = workspaces
    .filter((w) => w.kind === "team")
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  async function switchTo(orgId: string) {
    if (hookSwitchingId || orgId === active?.orgId) {
      setMenuOpen(false);
      return;
    }
    const next = workspaces.find((w) => w.orgId === orgId);
    await switchWorkspace({
      orgId,
      name: next?.name ?? "workspace",
      kind: next?.kind,
    });
    setMenuOpen(false);
    await load();
  }

  function openCreateDialog() {
    setMenuOpen(false);
    window.setTimeout(() => {
      setCreateOpen(true);
      setCreateError(null);
      setCreateName("");
    }, 0);
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    const name = createName.trim();
    if (name.length < 2 || name.length > 60) {
      setCreateError("Name must be 2–60 characters");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        org?: { id: string; name: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.org) {
        setCreateError(data?.error ?? "Could not create team");
        toast(data?.error ?? "Could not create team", { tone: "error" });
        return;
      }
      setCreateOpen(false);
      setCreateName("");
      toast(`Created ${data.org.name}`);
      window.dispatchEvent(new Event("workspace-changed"));
      await router.push(`/settings/organization?org=${data.org.id}#invites`);
      await load();
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  const settingsHref = active
    ? `/settings/organization?org=${active.orgId}`
    : "/settings/organization";
  const settingsLabel =
    active?.kind === "personal" ? "Workspace settings" : "Team settings";

  return (
    <div className="relative px-3 pb-2 pt-1" ref={rootRef}>
      <button
        type="button"
        data-testid="workspace-switcher"
        disabled={loading || Boolean(hookSwitchingId)}
        aria-expanded={menuOpen}
        aria-controls={listId}
        onClick={() => setMenuOpen((o) => !o)}
        className={cn(
          "flex w-full items-center gap-2 rounded-[6px] border border-[#E6E2D9] bg-[#FBFAF7] px-2 py-1.5 text-left",
          "outline-none hover:bg-[#EFEBE3] focus-visible:ring-2 focus-visible:ring-[#E85D33]",
          "disabled:opacity-60"
        )}
      >
        {active ? <Tile w={active} /> : null}
        <div className="min-w-0 flex-1">
          <p className="truncate font-[family-name:var(--font-outfit)] text-[13px] font-semibold tracking-[-0.01em] text-[#141414]">
            {active
              ? displayName(active)
              : loading
                ? "Loading…"
                : "Workspace"}
          </p>
          <p className="truncate text-[11px] text-[#5C5A55]">
            {active ? subline(active) : "—"}
          </p>
        </div>
        {hookSwitchingId ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-[#5C5A55]" />
        ) : (
          <ChevronsUpDown
            className="size-3.5 shrink-0 text-[#5C5A55]"
            strokeWidth={1.75}
          />
        )}
      </button>

      {menuOpen ? (
        <div
          id={listId}
          role="menu"
          data-testid="workspace-switcher-menu"
          className="absolute left-3 right-3 z-50 mt-1 rounded-[6px] border border-[#E6E2D9] bg-[#FBFAF7] p-1 text-[#141414] shadow-md"
        >
          <p className="px-2 py-1.5 text-[11px] font-medium tracking-[0.08em] text-[#8A8780]">
            PERSONAL
          </p>
          {personal.map((w) => (
            <button
              key={w.orgId}
              type="button"
              role="menuitem"
              data-testid={`workspace-item-${w.orgId}`}
              onClick={() => void switchTo(w.orgId)}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2 rounded-[4px] px-2 py-1.5 text-left text-[#141414]",
                "hover:bg-[#EFEBE3] focus:bg-[#EFEBE3] focus:outline-none",
                w.isActive && "bg-[#EFEBE3]"
              )}
            >
              <Tile w={w} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-[#141414]">
                  {displayName(w)}
                </p>
                <p className="text-[11px] text-[#5C5A55]">{subline(w)}</p>
              </div>
              {hookSwitchingId === w.orgId ? (
                <Loader2 className="size-3.5 animate-spin text-[#5C5A55]" />
              ) : w.isActive ? (
                <Check className="size-3.5 shrink-0 text-[#E85D33]" />
              ) : null}
            </button>
          ))}

          <p className="mt-1 px-2 py-1.5 text-[11px] font-medium tracking-[0.08em] text-[#8A8780]">
            TEAMS
          </p>
          {teams.length === 0 ? (
            <p className="px-2 py-1.5 text-[12px] text-[#8A8780]">No teams yet</p>
          ) : (
            teams.map((w) => (
              <button
                key={w.orgId}
                type="button"
                role="menuitem"
                data-testid={`workspace-item-${w.orgId}`}
                onClick={() => void switchTo(w.orgId)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-[4px] px-2 py-1.5 text-left text-[#141414]",
                  "hover:bg-[#EFEBE3] focus:bg-[#EFEBE3] focus:outline-none",
                  w.isActive && "bg-[#EFEBE3]"
                )}
              >
                <Tile w={w} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[#141414]">
                    {displayName(w)}
                  </p>
                  <p className="text-[11px] text-[#5C5A55]">{subline(w)}</p>
                </div>
                {hookSwitchingId === w.orgId ? (
                  <Loader2 className="size-3.5 animate-spin text-[#5C5A55]" />
                ) : w.isActive ? (
                  <Check className="size-3.5 shrink-0 text-[#E85D33]" />
                ) : null}
              </button>
            ))
          )}

          <div className="my-1 h-px bg-[#E6E2D9]" />
          <button
            type="button"
            role="menuitem"
            data-testid="workspace-create-team"
            onClick={openCreateDialog}
            className="flex w-full cursor-pointer items-center gap-2 rounded-[4px] px-2 py-1.5 text-left text-[13px] text-[#141414] hover:bg-[#EFEBE3] focus:bg-[#EFEBE3] focus:outline-none"
          >
            <Plus className="size-3.5 text-[#E85D33]" strokeWidth={2} />
            Create team
          </button>
          <Link
            href={settingsHref}
            role="menuitem"
            data-testid="workspace-team-settings"
            onClick={() => setMenuOpen(false)}
            className="flex w-full items-center gap-2 rounded-[4px] px-2 py-1.5 text-[13px] text-[#141414] hover:bg-[#EFEBE3] focus:bg-[#EFEBE3] focus:outline-none"
          >
            <Settings className="size-3.5 text-[#5C5A55]" strokeWidth={1.75} />
            {settingsLabel}
          </Link>
        </div>
      ) : null}

      {createOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          data-testid="create-team-dialog"
        >
          <form
            onSubmit={(e) => void createTeam(e)}
            className="w-full max-w-sm rounded-[8px] border border-[#E6E2D9] bg-[#FBFAF7] p-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-[family-name:var(--font-outfit)] text-[16px] font-semibold text-[#141414]">
              Create team
            </h2>
            <p className="mt-1 text-[13px] text-[#5C5A55]">
              Shared workspace for teammates. You become{" "}
              {formatTeamRole("owner")}.
            </p>
            <input
              autoFocus
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="Team name"
              maxLength={60}
              className="mt-4 w-full rounded-[6px] border border-[#E6E2D9] bg-white px-3 py-2 text-[14px] text-[#141414] outline-none focus:border-[#E85D33] focus:ring-1 focus:ring-[#E85D33]/30"
            />
            {createError ? (
              <p className="mt-2 text-[12px] text-red-700">{createError}</p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-[6px] px-3 py-1.5 text-[13px] text-[#5C5A55] hover:bg-[#EFEBE3]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-[6px] bg-[#E85D33] px-3 py-1.5 text-[13px] font-medium text-white hover:bg-[#d54f28] disabled:opacity-60"
              >
                {creating ? "Creating…" : "Create"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
