import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Integration card for the Tool Mesh. Every connector (GitHub, Notion,
 * Linear, Slack…) uses the same logo tile, header, section bands and footer.
 */
export function ConnectorCard({
  logo,
  name,
  badges,
  description,
  actions,
  footer,
  children,
  className,
  ...props
}: {
  logo: ReactNode;
  name: ReactNode;
  badges?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
} & ComponentProps<"article">) {
  return (
    <article
      data-slot="connector-card"
      className={cn(
        "overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]",
        className
      )}
      {...props}
    >
      <header className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span className="connector-logo" aria-hidden>
            {logo}
          </span>
          <div className="min-w-0 space-y-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold tracking-[-0.015em] text-[var(--foreground)]">
                {name}
              </h3>
              {badges}
            </div>
            {description ? (
              <p className="max-w-2xl text-sm leading-relaxed text-[var(--muted-foreground)]">
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
            {actions}
          </div>
        ) : null}
      </header>
      {children}
      {footer ? (
        <footer className="border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-3 text-xs leading-relaxed text-[var(--text-tertiary)]">
          {footer}
        </footer>
      ) : null}
    </article>
  );
}

export function ConnectorSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid gap-4 border-t border-[var(--border-subtle)] px-6 py-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8",
        className
      )}
    >
      <div>
        <h4 className="text-sm font-semibold text-[var(--foreground)]">
          {title}
        </h4>
        {description ? (
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
            {description}
          </p>
        ) : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** Connection state — the only badge on a connector card that uses color. */
export function ConnectorStatus({ connected }: { connected: boolean }) {
  return (
    <span
      data-testid="connector-status"
      data-connected={connected ? "true" : "false"}
      className={cn("meta-pill", connected && "meta-pill-success")}
    >
      <span className="meta-pill-dot" aria-hidden />
      {connected ? "Connected" : "Not connected"}
    </span>
  );
}
