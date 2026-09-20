import type { ReactNode } from "react";
import { SECTIONS, type SectionId } from "@/lib/section-accents";
import { cn } from "@/lib/utils";

/**
 * App page header — restrained title + subtitle (Session Detail language).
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
    <header
      data-section={section}
      className={cn(
        "page-header flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="page-header-copy max-w-2xl min-w-0">
        <p className="page-eyebrow">{label}</p>
        <h1 className="page-title">{title}</h1>
        {description ? (
          <div className="page-subtitle">{description}</div>
        ) : null}
      </div>
      {actions ? (
        <div className="page-header-actions flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
