import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Dashed in-card empty state — icon, short bold message, muted supporting line.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  className,
  children,
  ...props
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
} & ComponentProps<"div">) {
  return (
    <div className={cn("app-empty", className)} {...props}>
      <span className="app-empty-icon" aria-hidden>
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <p className="mt-3 text-sm font-semibold text-[var(--foreground)]">
        {title}
      </p>
      {description ? (
        <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-[var(--muted-foreground)]">
          {description}
        </p>
      ) : null}
      {children}
    </div>
  );
}
