"use client";

import { Fragment } from "react";
import {
  CAPABILITY_ROWS,
  ROLES,
  ROLE_META,
  capabilityCell,
  type Capability,
  type Role,
} from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { ProceduralSquareParticles } from "@/components/landing/dissolve-edge";

const GROUP_ORDER = [
  "Driving",
  "Control",
  "Collaboration",
  "Governance",
  "Admin",
] as const;

type CapabilityGroup = (typeof GROUP_ORDER)[number];

function CellBadge({
  role,
  capability,
  highlight,
}: {
  role: Role;
  capability: Capability;
  highlight?: boolean;
}) {
  const cell = capabilityCell(role, capability);
  if (cell.kind === "yes") {
    return (
      <span
        className={cn(
          "inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium",
          highlight
            ? "bg-[var(--accent)] text-white"
            : "bg-[var(--surface-2)] text-[var(--foreground)]"
        )}
        title="Allowed"
      >
        Yes
      </span>
    );
  }
  if (cell.kind === "no") {
    return (
      <span
        className="inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] text-[var(--text-tertiary)]"
        title="Not allowed"
      >
        —
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium",
        highlight
          ? "bg-[var(--accent)]/15 text-[var(--accent)]"
          : "bg-[var(--warn-bg)] text-[var(--warn)]"
      )}
      title={cell.note}
    >
      {cell.short}
    </span>
  );
}

function StatusChip({
  role,
  capability,
}: {
  role: Role;
  capability: Capability;
}) {
  const cell = capabilityCell(role, capability);
  if (cell.kind === "yes") {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium text-[#141414] bg-[#EDEAE3]">
        Yes
      </span>
    );
  }
  if (cell.kind === "no") {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[11px] text-[var(--text-tertiary)]">
        —
      </span>
    );
  }
  return (
    <span
      className="inline-flex shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium bg-[var(--warn-bg)] text-[var(--warn)]"
      title={cell.note}
    >
      {cell.short}
    </span>
  );
}

export function CapabilityMatrixLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted-foreground)]">
      <li>
        <span className="font-medium text-[var(--foreground)]">Yes</span> —
        allowed for this role
      </li>
      <li>
        <span className="font-medium text-[var(--warn)]">Controller</span> — only
        while holding the pen
      </li>
      <li>
        <span className="font-medium text-[var(--warn)]">Mode</span> — depends on
        Open / Request / Locked
      </li>
      <li>
        <span className="font-medium text-[var(--warn)]">Policy</span> — only if
        checkpoint <code className="font-mono text-[11px]">required_role</code>{" "}
        matches
      </li>
    </ul>
  );
}

type MatrixProps = {
  highlightRole?: Role | null;
  groups?: CapabilityGroup[];
  className?: string;
};

export function CapabilityMatrix({
  highlightRole,
  groups,
  className,
}: MatrixProps) {
  const rows = groups
    ? CAPABILITY_ROWS.filter((r) => groups.includes(r.group))
    : CAPABILITY_ROWS;

  const byGroup = new Map<CapabilityGroup, typeof rows>();
  for (const group of GROUP_ORDER) {
    const list = rows.filter((r) => r.group === group);
    if (list.length) byGroup.set(group, list);
  }

  // CSS grid (not <table>): sticky first column paints reliably over scrolled cells.
  const gridTemplate = "240px repeat(6, minmax(84px, 1fr))";

  return (
    <div className={cn("w-full", className)}>
      <p className="mb-2 text-[12px] text-[var(--text-tertiary)] md:hidden">
        Scroll to see all roles →
      </p>
      <div className="w-full overflow-x-auto">
        <div
          data-testid="capability-matrix"
          role="table"
          className="min-w-[760px] text-[13px]"
        >
          <div
            role="row"
            className="sticky top-0 z-20 grid border-b border-[var(--border-subtle)] bg-[#F7F5F0]"
            style={{ gridTemplateColumns: gridTemplate }}
          >
            <div
              role="columnheader"
              className="sticky left-0 z-30 bg-[#F7F5F0] py-2.5 pr-3 font-medium text-[var(--muted-foreground)] shadow-[2px_0_0_0_var(--border-subtle)]"
            >
              Capability
            </div>
            {ROLES.map((role) => (
              <div
                key={role}
                role="columnheader"
                className={cn(
                  "whitespace-nowrap px-2 py-2.5 text-center font-medium",
                  highlightRole === role
                    ? "text-[var(--accent)]"
                    : "text-[var(--foreground)]"
                )}
              >
                {ROLE_META[role].label}
              </div>
            ))}
          </div>

          {[...byGroup.entries()].map(([group, groupRows]) => (
            <Fragment key={group}>
              <div
                role="row"
                className="grid bg-[#EFECE6]"
                style={{ gridTemplateColumns: gridTemplate }}
              >
                <div
                  role="rowheader"
                  className="sticky left-0 z-10 col-span-7 bg-[#EFECE6] py-2.5 pt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]"
                >
                  {group}
                </div>
              </div>
              {groupRows.map((row) => (
                <div
                  key={row.id}
                  role="row"
                  className="grid border-b border-[var(--border-subtle)]/80"
                  style={{ gridTemplateColumns: gridTemplate }}
                >
                  <div
                    role="rowheader"
                    className="sticky left-0 z-10 bg-[#F7F5F0] py-2.5 pr-3 text-[var(--foreground)] shadow-[2px_0_0_0_var(--border-subtle)] [overflow-wrap:anywhere]"
                  >
                    {row.label}
                  </div>
                  {ROLES.map((role) => (
                    <div
                      key={role}
                      role="cell"
                      className={cn(
                        "px-2 py-2.5 text-center whitespace-nowrap",
                        highlightRole === role && "bg-[var(--accent)]/5"
                      )}
                    >
                      <CellBadge
                        role={role}
                        capability={row.id}
                        highlight={highlightRole === role}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

/** One-role grouped list for the session Roles drawer. */
export function RoleCapabilityList({
  role,
  className,
}: {
  role: Role;
  className?: string;
}) {
  const byGroup = new Map<CapabilityGroup, typeof CAPABILITY_ROWS>();
  for (const group of GROUP_ORDER) {
    const list = CAPABILITY_ROWS.filter((r) => r.group === group);
    if (list.length) byGroup.set(group, list);
  }

  return (
    <div
      data-testid="role-capability-list"
      className={cn("w-full min-w-0", className)}
    >
      {[...byGroup.entries()].map(([group, groupRows], groupIndex) => (
        <div key={group} className={cn(groupIndex > 0 && "mt-5")}>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
            {group}
          </p>
          <ul className="divide-y divide-[var(--border-subtle)]/80 border-t border-[var(--border-subtle)]/80">
            {groupRows.map((row) => {
              const cell = capabilityCell(role, row.id);
              const helper =
                cell.kind === "conditional" ? cell.note : undefined;
              return (
                <li
                  key={row.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3"
                >
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="text-[13px] leading-snug text-[#141414]">
                      {row.label}
                    </p>
                    {helper ? (
                      <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-tertiary)]">
                        {helper}
                      </p>
                    ) : null}
                  </div>
                  <StatusChip role={role} capability={row.id} />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function RoleCardsGrid() {
  return (
    <div
      data-testid="role-cards"
      className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
    >
      {ROLES.map((role) => {
        const meta = ROLE_META[role];
        return (
          <article
            key={role}
            data-testid={`role-card-${role}`}
            className="page-feature-card"
          >
            <div className="relative w-full overflow-visible">
              <ProceduralSquareParticles height={72} tuck={2} />
              <div className="page-feature-card__well">
                <h3 className="page-feature-card__title">{meta.label}</h3>
                <p className="page-feature-card__body mt-2">{meta.whoFor}</p>
                <RoleMetaLists meta={meta} dark />
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function RoleMetaLists({
  meta,
}: {
  meta: (typeof ROLE_META)[Role];
  dark?: boolean;
}) {
  return (
    <div className="mt-4 space-y-3 text-[12px] leading-relaxed">
      <div>
        <p className="font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
          Can
        </p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--muted-foreground)]">
          {meta.can.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-semibold uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
          Cannot
        </p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--muted-foreground)]">
          {meta.cannot.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      <p className="border-t border-[var(--border-subtle)] pt-3 text-[var(--muted-foreground)]">
        <span className="font-medium text-[var(--foreground)]">Example:</span>{" "}
        {meta.example}
      </p>
    </div>
  );
}
