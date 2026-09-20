"use client";

/**
 * Adapted from 21st.dev Bento Grid patterns — cream editorial restyle.
 * Dark cards on cream page; no neon glow borders.
 */
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export type LandingBentoItem = {
  title: string;
  description: string;
  visual: ReactNode;
  status?: string;
  colSpan?: 1 | 2;
};

export function LandingBentoGrid({ items }: { items: LandingBentoItem[] }) {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 md:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.title}
          className={cn(
            "group relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border-dark)] bg-[var(--surface-dark)] p-5 text-[var(--text-on-dark)] transition-all duration-300",
            "hover:-translate-y-1 hover:shadow-[0_20px_50px_rgba(0,0,0,0.25)]",
            item.colSpan === 2 ? "md:col-span-2" : "md:col-span-1"
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-semibold tracking-tight text-[var(--text-on-dark)]">
              {item.title}
            </h3>
            {item.status ? (
              <span className="shrink-0 rounded-md bg-white/5 px-2 py-1 text-[10px] uppercase tracking-wide text-[var(--text-muted-on-dark)]">
                {item.status}
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted-on-dark)]">
            {item.description}
          </p>
          <div className="mt-4 flex-1">{item.visual}</div>
        </div>
      ))}
    </div>
  );
}
