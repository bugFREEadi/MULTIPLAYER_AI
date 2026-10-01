"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { useToast } from "@/components/app-toast";
import { workspaceDisplayName } from "@/lib/team-labels";

export type SwitchTarget = {
  orgId: string;
  name: string;
  kind?: string | null;
};

/**
 * One switch path for the sidebar and the Team settings Viewing popover.
 * Order: POST active workspace → route → close live SSE (via workspace-changed)
 * → refresh → toast.
 */
export function useSwitchWorkspace() {
  const router = useRouter();
  const pathname = usePathname() || "";
  const { toast } = useToast();
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const busy = useRef(false);

  const switchWorkspace = useCallback(
    async (target: SwitchTarget) => {
      if (busy.current || !target.orgId) return;
      busy.current = true;
      setSwitchingId(target.orgId);
      try {
        const onSessionOrBranch = /^\/sessions\/.+/.test(pathname);
        // Drop the old session stream before the POST so a reconnect cannot
        // auto-switch the workspace back to the session's team.
        if (onSessionOrBranch) {
          window.dispatchEvent(
            new CustomEvent("workspace-changed", {
              detail: { orgId: target.orgId, phase: "start" },
            })
          );
        }

        const res = await fetch("/api/me/active-workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orgId: target.orgId }),
          cache: "no-store",
        });
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!res.ok) {
          toast(data?.error ?? "Could not switch workspace", { tone: "error" });
          return;
        }

        const label = workspaceDisplayName({
          kind: target.kind,
          name: target.name,
        });

        window.dispatchEvent(
          new CustomEvent("workspace-changed", {
            detail: { orgId: target.orgId },
          })
        );

        if (onSessionOrBranch) {
          router.replace("/sessions");
        } else if (
          pathname.startsWith("/settings/organization") ||
          pathname.startsWith("/settings/team")
        ) {
          router.replace(`/settings/organization?org=${target.orgId}`);
        } else {
          router.refresh();
        }

        toast(`Switched to ${label}`);
      } finally {
        busy.current = false;
        setSwitchingId(null);
      }
    },
    [pathname, router, toast]
  );

  return { switchWorkspace, switchingId };
}
