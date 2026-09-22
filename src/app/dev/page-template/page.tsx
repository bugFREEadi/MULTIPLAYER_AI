import type { Metadata } from "next";
import {
  MarketingAccent,
  MarketingPageShell,
  PageCtaRow,
} from "@/components/landing/marketing-page-shell";

export const metadata: Metadata = {
  title: "Page template (dev)",
  robots: { index: false, follow: false },
  description: "Blank shared marketing page shell — visual QA only.",
};

/**
 * Blank test route for the shared MarketingPageShell.
 * Not linked from the footer — for design review before migrating real pages.
 */
export default function PageTemplateDevPage() {
  return (
    <MarketingPageShell
      eyebrow="Template"
      title={
        <>
          Shared marketing <MarketingAccent>page</MarketingAccent> shell
        </>
      }
      lead="Cream clearance, particle dissolve into a dark header band, then cream body — same lattice, type, and palette as the homepage."
      cta={
        <PageCtaRow
          links={[
            { href: "/contact", label: "Contact" },
            { href: "/#governance", label: "See governance", variant: "ghost" },
          ]}
        />
      }
    >
      <section className="page-section">
        <h2 className="page-h2">Body section one</h2>
        <p className="page-body">
          Placeholder body copy using the homepage body scale (17 / 300 / 28).
          Replace this when migrating Agents, About, Security, Contact, and
          Coming soon stubs onto this shell.
        </p>
      </section>
      <section className="page-section">
        <h2 className="page-h2">Body section two</h2>
        <p className="page-body">
          Second section confirms H2 spacing and the CTA row below — Back to
          home plus up to two contextual links.
        </p>
      </section>
    </MarketingPageShell>
  );
}
