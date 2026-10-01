"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RoleCapabilityList } from "@/components/roles/capability-matrix";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  ROLE_META,
  ROLES,
  controlModeDrawerText,
  isRole,
  type ControlMode,
  type Role,
} from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { WorkspaceHelpView } from "@/components/workspace-help-view";
import { WHO_CAN_SEE, ACCESS_FAQ } from "@/lib/workspace-help";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  viewerRole: string | null | undefined;
  controlMode: ControlMode | null | undefined;
};

export function RolesDrawer({
  open,
  onOpenChange,
  viewerRole,
  controlMode,
}: Props) {
  const role: Role | null = viewerRole && isRole(viewerRole) ? viewerRole : null;
  const meta = role ? ROLE_META[role] : null;
  const mode: ControlMode = controlMode ?? "request";
  const [selectedRole, setSelectedRole] = useState<Role>(role ?? "owner");
  const [helpOpen, setHelpOpen] = useState(false);
  const [personalOpen, setPersonalOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedRole(role ?? "owner");
    }
  }, [open, role]);

  const selectedMeta = ROLE_META[selectedRole];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="roles-drawer"
        className="flex !w-full max-w-[480px] flex-col gap-0 border-[var(--border-subtle)] bg-[#F7F5F0] p-0 sm:!max-w-[480px]"
      >
        <SheetHeader className="shrink-0 border-b border-[var(--border-subtle)] px-5 py-4 text-left">
          <SheetTitle className="font-[family-name:var(--font-outfit)] text-[17px] text-[#141414]">
            Roles
          </SheetTitle>
          <SheetDescription className="text-[13px] text-[#5C5A55]">
            What each seat can do in this session — matching server enforcement.
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <div>
            <button
              type="button"
              data-testid="roles-who-can-see"
              className="text-sm font-medium text-[#E85D33]"
              onClick={() => setHelpOpen((open) => !open)}
            >
              Who can see a session?
            </button>
            {helpOpen ? (
              <div className="mt-2 space-y-2 text-xs text-[#5C5A55]">
                {WHO_CAN_SEE.map((row) => (
                  <p key={row.who}>
                    {row.who}: {row.private} / {row.team}
                  </p>
                ))}
                {ACCESS_FAQ.map((item) => (
                  <p key={item.q}>
                    <span className="text-[#141414]">{item.q}</span> {item.a}
                  </p>
                ))}
                <Link href="/help/roles#who-can-see" className="text-[#E85D33]">
                  Learn more
                </Link>
              </div>
            ) : null}
            <button
              type="button"
              data-testid="roles-personal-vs-team"
              className="mt-3 text-sm font-medium text-[#E85D33]"
              onClick={() => setPersonalOpen((open) => !open)}
            >
              Personal vs team
            </button>
            {personalOpen ? (
              <div className="mt-3">
                <WorkspaceHelpView />
              </div>
            ) : null}
          </div>
          <div
            data-testid="roles-drawer-you"
            className="rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-3"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
              You are
            </p>
            <p className="mt-1 text-[15px] font-semibold text-[#141414]">
              {meta?.label ?? "Unknown role"}
            </p>
            {meta ? (
              <p className="mt-1 text-[13px] leading-snug text-[#5C5A55]">
                {meta.whoFor}
              </p>
            ) : null}
          </div>

          <div
            data-testid="roles-drawer-mode"
            className="rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-3"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
              This session
            </p>
            <p className="mt-1 text-[13px] leading-snug text-[#141414]">
              {controlModeDrawerText(mode)}
            </p>
          </div>

          <div className="min-w-0">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
              Browse role
            </p>
            <div
              data-testid="roles-drawer-tabs"
              role="tablist"
              aria-label="Session roles"
              className="flex gap-1 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {ROLES.map((r) => {
                const active = selectedRole === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`roles-tab-${r}`}
                    onClick={() => setSelectedRole(r)}
                    className={cn(
                      "shrink-0 whitespace-nowrap rounded px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                      active
                        ? "bg-[#141414] text-white"
                        : "bg-[var(--surface)] text-[#5C5A55] hover:bg-[var(--surface-hover)] hover:text-[#141414]"
                    )}
                  >
                    {ROLE_META[r].label}
                  </button>
                );
              })}
            </div>
            {selectedRole !== role && selectedMeta ? (
              <p className="mt-2 text-[12px] leading-snug text-[#5C5A55]">
                {selectedMeta.whoFor}
              </p>
            ) : null}
          </div>

          <RoleCapabilityList role={selectedRole} />
        </div>

        <div className="shrink-0 border-t border-[var(--border-subtle)] px-5 py-3">
          <Link
            href="/help/roles"
            target="_blank"
            rel="noreferrer"
            className="flex h-9 w-full items-center justify-center rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] text-[13px] font-medium text-[#141414] hover:bg-[var(--surface-hover)]"
          >
            Full guide →
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
