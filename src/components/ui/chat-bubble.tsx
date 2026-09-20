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
        "rounded-lg px-3.5 py-2 text-[14px] leading-[1.55] whitespace-pre-wrap",
        variant === "sent"
          ? "rounded-br-sm bg-[color-mix(in_srgb,var(--chat-user)_78%,#1a1a1a)] text-[var(--chat-user-fg)]"
          : "rounded-bl-sm bg-[var(--surface-2)] text-[var(--chat-agent-fg)]",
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
  className,
  sent,
}: {
  fallback: string;
  className?: string;
  sent?: boolean;
}) {
  return (
    <span
      className={cn(
        "mb-4 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold",
        sent
          ? "bg-[var(--accent-pink-muted)] text-[var(--accent-pink)]"
          : "bg-[var(--surface-2)] text-[var(--muted-foreground)]",
        className
      )}
      aria-hidden
    >
      {fallback}
    </span>
  );
}
