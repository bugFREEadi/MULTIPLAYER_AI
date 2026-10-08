"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Chat bubble layout — adapted from 21st.dev jakobhoeg/chat-bubble.
 * Restrained for a Linear/Vercel-like collaboration surface.
 */
export function ChatBubble({
  variant = "received",
  className,
  children,
}: {
  variant?: "sent" | "received";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "mb-0.5 flex items-end gap-2",
        variant === "sent" && "flex-row-reverse",
        className
      )}
    >
      {children}
    </div>
  );
}

export function ChatBubbleMessage({
  variant = "received",
  className,
  children,
  ...props
}: {
  variant?: "sent" | "received";
  className?: string;
  children?: React.ReactNode;
} & React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        // The wrapper aligns bubbles with `items-start`/`items-end`, so a
        // bubble sizes to fit-content — which is never smaller than its
        // min-content width. `max-w-full` caps it at the wrapper instead, so
        // an unbreakable code line scrolls inside the bubble rather than
        // stretching it past the timeline.
        "min-w-0 max-w-full rounded-[10px] border px-4 py-2.5 text-[14px] leading-[1.6] whitespace-pre-wrap",
        variant === "sent"
          ? "rounded-br-[3px] border-transparent bg-[var(--chat-user)] text-[var(--chat-user-fg)]"
          : "rounded-bl-[3px] border-[var(--chat-agent-border)] bg-[var(--chat-agent)] text-[var(--chat-agent-fg)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function ChatBubbleAvatar({
  fallback,
  icon,
  className,
  sent,
}: {
  fallback: string;
  /** Rendered instead of the fallback text (e.g. agent glyph). */
  icon?: React.ReactNode;
  className?: string;
  sent?: boolean;
}) {
  return (
    <span
      className={cn(
        "mb-5 flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tracking-wide",
        sent
          ? "bg-[var(--accent)] text-white"
          : "bg-[var(--mp-ink)] text-[var(--mp-cream)]",
        className
      )}
      aria-hidden
    >
      {icon ?? fallback}
    </span>
  );
}
