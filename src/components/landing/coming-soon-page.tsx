import {
  MarketingPageShell,
  PageCtaRow,
} from "@/components/landing/marketing-page-shell";

/**
 * Shared cream “Coming soon” shell for marketing stub routes.
 * Wraps MarketingPageShell so stubs match Agents / About / Security chrome.
 */
export function ComingSoon({
  title,
  eyebrow = "Coming soon",
  description = "This page is on the way. We’re shipping the product first — documentation and supporting surfaces follow.",
  note,
}: {
  title: string;
  eyebrow?: string;
  description?: string;
  note?: string;
}) {
  return (
    <MarketingPageShell
      eyebrow={eyebrow}
      title={title}
      lead={description}
      cta={
        <PageCtaRow
          primary={{ label: "Back to home", href: "/", variant: "outline" }}
          secondary={{ label: "Contact", href: "/contact", variant: "ghost" }}
          showHome={false}
        />
      }
    >
      {note ? <p className="page-body">{note}</p> : null}
      {!note ? (
        <p className="page-body">
          Until this surface ships, the homepage remains the source of truth for
          product positioning.
        </p>
      ) : null}
    </MarketingPageShell>
  );
}

/** @deprecated Use ComingSoon */
export const ComingSoonPage = ComingSoon;
