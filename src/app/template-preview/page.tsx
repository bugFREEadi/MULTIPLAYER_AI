import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  MarketingAccent,
  MarketingPageShell,
  MarketingSectionHeader,
  PageCtaRow,
} from "@/components/landing/marketing-page-shell";

export const metadata: Metadata = {
  title: "Page template preview",
  robots: { index: false, follow: false },
  description:
    "Blank shared marketing page shell — visual QA before real page content.",
};

/**
 * Blank test route for MarketingPageShell.
 * Placeholder copy only — real Agents / Security / About / Contact come next.
 */
export default function TemplatePreviewPage() {
  return (
    <MarketingPageShell
      eyebrow="Template"
      title={
        <>
          Shared page <MarketingAccent>shell</MarketingAccent>
        </>
      }
      lead="This is the shared marketing page template. Real Agents / Security / About / Contact content will plug into this shell next."
      headerActions={
        <>
          <Link
            href="/"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Get started
          </Link>
          <Link
            href="/"
            className={cn(
              buttonVariants({ size: "lg", variant: "outline" }),
              "outline-on-dark rounded-none font-semibold"
            )}
          >
            See the product
          </Link>
        </>
      }
      cta={
        <PageCtaRow
          headline="Template ready for real pages."
          primary={{ label: "Get started", href: "/" }}
          tertiary={{ label: "Back to home", href: "/" }}
        />
      }
    >
      <MarketingSectionHeader title="How pages will use this" />
      <p className="page-body mt-5">
        Children render in the cream body under the particle header. Each route
        supplies eyebrow, title (with one accent word), lead, optional header
        CTAs, section children, and an optional PageCtaRow — without restyling
        nav, footer, particles, or type.
      </p>
      <p className="page-body mt-4">
        Feature grids, step cards, and dark bands stay as section children
        composed per page. This preview stays placeholder-only until the shell
        is approved.
      </p>
    </MarketingPageShell>
  );
}
