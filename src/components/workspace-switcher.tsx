"use client";

import { Check, ChevronsUpDown, Plus, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type WorkspaceItem = {
  orgId: string;
  name: string;
  kind: "personal" | "team";
  orgRole: string;
  memberCount: number;
  isActive: boolean;
};

function badgeLabel(w: WorkspaceItem) {
  if (w.kind === "personal") return "Personal";
  return `Team · ${w.memberCount} member${w.memberCount === 1 ? "" : "s"}`;
}

/**
 * Sidebar workspace switcher — Personal first, then Team organizations.
 * Dashboard tokens: cream #F7F5F0, ink #141414, muted #5C5A55, accent #E85D33.
 */
export function WorkspaceSwitcher() {
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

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

  const active = workspaces.find((w) => w.isActive) ?? workspaces[0];

  async function switchTo(orgId: string) {
    if (switching || orgId === active?.orgId) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/me/active-workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId }),
      });
      if (!res.ok) return;
      await load();
      router.refresh();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("workspace-changed"));
      }
    } finally {
      setSwitching(false);
    }
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    const name = createName.trim();
    if (!name) {
      setCreateError("Name is required");
      return;
    }
    setSwitching(true);
    try {
      const res = await fetch("/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setCreateError(data?.error ?? "Could not create organization");
        return;
      }
      setCreateOpen(false);
      setCreateName("");
      await load();
      router.refresh();
      router.push("/sessions");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("workspace-changed"));
      }
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div className="px-3 pb-2 pt-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          data-testid="workspace-switcher"
          disabled={loading || switching}
          className={cn(
            "flex w-full items-center gap-2 rounded-[6px] border border-[#E8E4DC] bg-[#F7F5F0] px-2.5 py-2 text-left",
            "outline-none hover:border-[#D4CFC4] focus-visible:ring-2 focus-visible:ring-[#E85D33]/40",
            "disabled:opacity-60"
          )}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate font-[family-name:var(--font-outfit)] text-[13px] font-semibold tracking-[-0.01em] text-[#141414]">
              {active?.name ?? (loading ? "Loading…" : "Workspace")}
            </p>
            <p className="truncate text-[11px] text-[#5C5A55]">
              {active ? badgeLabel(active) : "—"}
            </p>
          </div>
          <ChevronsUpDown
            className="size-3.5 shrink-0 text-[#5C5A55]"
            strokeWidth={1.75}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="w-[220px] rounded-[6px] border-[#E8E4DC] bg-[#F7F5F0] p-1 shadow-md"
        >
          {workspaces.map((w) => (
            <DropdownMenuItem
              key={w.orgId}
              onSelect={() => void switchTo(w.orgId)}
              className="flex cursor-pointer items-start gap-2 rounded-[4px] px-2 py-1.5 focus:bg-[#EDE9E1]"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-[#141414]">
                  {w.name}
                </p>
                <p className="text-[11px] text-[#5C5A55]">{badgeLabel(w)}</p>
              </div>
              {w.isActive ? (
                <Check className="mt-0.5 size-3.5 shrink-0 text-[#E85D33]" />
              ) : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator className="bg-[#E8E4DC]" />
          <DropdownMenuItem
            onSelect={() => {
              setCreateOpen(true);
              setCreateError(null);
            }}
            className="cursor-pointer gap-2 rounded-[4px] px-2 py-1.5 text-[13px] text-[#141414] focus:bg-[#EDE9E1]"
          >
            <Plus className="size-3.5 text-[#E85D33]" strokeWidth={2} />
            Create team organization
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => router.push("/settings/organization")}
            className="cursor-pointer gap-2 rounded-[4px] px-2 py-1.5 text-[13px] text-[#141414] focus:bg-[#EDE9E1]"
          >
            <Settings className="size-3.5 text-[#5C5A55]" strokeWidth={1.75} />
            Organization settings
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <form
            onSubmit={(e) => void createTeam(e)}
            className="w-full max-w-sm rounded-[8px] border border-[#E8E4DC] bg-[#F7F5F0] p-5 shadow-lg"
          >
            <h2 className="font-[family-name:var(--font-outfit)] text-[16px] font-semibold text-[#141414]">
              Create team organization
            </h2>
            <p className="mt-1 text-[13px] text-[#5C5A55]">
              Shared workspace for teammates. You become Owner.
            </p>
            <input
              autoFocus
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="Organization name"
              className="mt-4 w-full rounded-[6px] border border-[#E8E4DC] bg-white px-3 py-2 text-[14px] text-[#141414] outline-none focus:border-[#E85D33] focus:ring-1 focus:ring-[#E85D33]/30"
            />
            {createError ? (
              <p className="mt-2 text-[12px] text-red-700">{createError}</p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-[6px] px-3 py-1.5 text-[13px] text-[#5C5A55] hover:bg-[#EDE9E1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={switching}
                className="rounded-[6px] bg-[#E85D33] px-3 py-1.5 text-[13px] font-medium text-white hover:bg-[#d54f28] disabled:opacity-60"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
