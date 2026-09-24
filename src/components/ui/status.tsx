import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Status pill — cream / ink / orange palette.
 * `live` uses the brand accent (active signal); others stay quiet cream chips.
 */
const statusVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-[var(--radius)] border px-2.5 py-1 font-medium text-xs transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--muted-foreground)] **:data-[slot=status-indicator]:bg-[var(--text-tertiary)]",
        live: "border-transparent bg-[var(--accent-muted)] text-[var(--accent)] **:data-[slot=status-indicator]:bg-[var(--accent)]",
        success:
          "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)] **:data-[slot=status-indicator]:bg-[var(--success)]",
        warning:
          "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn)] **:data-[slot=status-indicator]:bg-[var(--warn)]",
        error:
          "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)] **:data-[slot=status-indicator]:bg-[var(--danger)]",
        info: "border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info)] **:data-[slot=status-indicator]:bg-[var(--info)]",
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
