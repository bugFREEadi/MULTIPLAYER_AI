"use client";

import { useState } from "react";

export function FlashBanner({
  message,
}: {
  message: string;
}) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div
      data-testid="onboarding-flash"
      className="flex items-start gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted-foreground)]"
    >
      <p className="min-w-0 flex-1 leading-snug text-[var(--foreground)]">
        {message}
      </p>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="shrink-0 text-xs text-[var(--text-tertiary)] hover:text-[var(--foreground)]"
        aria-label="Dismiss"
      >
        Dismiss
      </button>
    </div>
  );
}
