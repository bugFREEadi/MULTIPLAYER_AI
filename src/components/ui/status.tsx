import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Status pill — adapted from 21st.dev diceui/status for our grey/pink palette.
 * `live` uses pink (active signal); others stay high-contrast grey fills.
 */
const statusVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full border px-2.5 py-1 font-medium text-xs transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-[#2e2e2e] text-[#e5e5e5] **:data-[slot=status-indicator]:bg-[#a3a3a3]",
        live: "border-transparent bg-[var(--accent-pink-muted)] text-[var(--accent-pink)] **:data-[slot=status-indicator]:bg-[var(--accent-pink)]",
        success:
          "border-transparent bg-[#333333] text-[#f5f5f5] **:data-[slot=status-indicator]:bg-[#e5e5e5]",
        warning:
          "border-transparent bg-[#3a3a3a] text-[#f5f5f5] **:data-[slot=status-indicator]:bg-[#d4d4d4]",
        error:
          "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)] **:data-[slot=status-indicator]:bg-[var(--danger)]",
        info: "border-transparent bg-[#2e2e2e] text-[#e5e5e5] **:data-[slot=status-indicator]:bg-[#c4c4c4]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

function Status({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof statusVariants>) {
  return (
    <span
      data-slot="status"
      data-variant={variant ?? undefined}
      className={cn(statusVariants({ variant }), className)}
      {...props}
    />
  );
}

function StatusIndicator({
  className,
  pulse,
  ...props
}: React.ComponentProps<"span"> & { pulse?: boolean }) {
  return (
    <span
      data-slot="status-indicator"
      className={cn(
        "relative flex size-1.5 shrink-0 rounded-full bg-current",
        pulse &&
          "before:absolute before:inset-0 before:animate-ping before:rounded-full before:bg-inherit before:opacity-60",
        className
      )}
      {...props}
    />
  );
}

function StatusLabel({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="status-label"
      className={cn("leading-none capitalize", className)}
      {...props}
    />
  );
}

export { Status, StatusIndicator, StatusLabel, statusVariants };
