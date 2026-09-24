import type { ReactNode } from "react";
import { SECTIONS, type SectionId } from "@/lib/section-accents";
import { cn } from "@/lib/utils";

/**
 * App page header — eyebrow, title row (title + right-aligned actions),
 * description, hairline divider. One pattern for every dashboard page.
 */
export function PageHeader({
  section,
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  section: SectionId;
  /** Override default section eyebrow if needed */
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const label = eyebrow ?? SECTIONS[section].eyebrow;

  return (
    <header data-section={section} className={cn("page-header", className)}>
      <p className="page-eyebrow">{label}</p>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <h1 className="page-title min-w-0">{title}</h1>
        {actions ? (
          <div className="page-header-actions flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
      {description ? (
        <div className="page-subtitle">{description}</div>
      ) : null}
    </header>
  );
}
