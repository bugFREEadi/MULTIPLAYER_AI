"use client";

import { cn } from "@/lib/utils";

/**
 * Usage meter — adapted from 21st.dev API Usage Meter Card (cnippet-dev/v-meter-8).
 * Visual pattern only; values passed from the parent.
 * `section` / `pink` = product accent; cream = attention; red = soft-lock.
 */
export function UsageMeter({
  label,
  valueLabel,
  value,
  max = 100,
  tone = "section",
  className,
}: {
  label: string;
  valueLabel: string;
  value: number;
  max?: number;
  tone?: "section" | "pink" | "red" | "cream" | "neutral";
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const bar =
    tone === "red"
      ? "bg-[var(--accent-red)]"
      : tone === "cream"
        ? "bg-[var(--accent-cream)]"
        : tone === "pink" || tone === "section"
          ? "section-fill"
          : "bg-neutral-400";

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-[var(--foreground)]">{label}</p>
        <p className="text-meta tabular-nums">{valueLabel}</p>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-[var(--surface-2)] ring-1 ring-[var(--border)]">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-300",
            bar
          )}
          style={{ width: `${pct}%` }}
          data-testid="budget-progress"
        />
      </div>
    </div>
  );
}
