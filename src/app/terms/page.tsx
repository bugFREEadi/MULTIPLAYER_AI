import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import {
  MarketingDarkBand,
  MarketingFeatureGrid,
  MarketingIntroSection,
  MarketingStepList,
} from "@/components/landing/marketing-blocks";
import {
  MarketingAccent,
  MarketingPageShell,
  PageCtaRow,
} from "@/components/landing/marketing-page-shell";

export const metadata: Metadata = {
  title: "Terms",
  description:
    "Multiplayer AI terms placeholder — drafting customer terms covering acceptable use, accounts, AI outputs, and liability. Not legal advice; not a binding agreement.",
};

const TOPICS = [
  {
    title: "Accounts & access",
    body: "Who may use the service, org admin responsibilities, and suspending access for abuse or security risk.",
    chip: "To be finalized in the published Terms.",
  },
  {
    title: "Acceptable use",
    body: "Rules for sessions, agents, and Tool Mesh — including prohibitions on misuse, illegal content, and attempts to bypass checkpoints or audit controls.",
    chip: "To be finalized in the published Terms.",
  },
  {
    title: "AI outputs & IP direction",
    body: "How we intend to treat model outputs and customer content at a high level — finalized only in counsel-approved terms (no invented IP assignments here).",
    chip: "To be finalized in the published Terms.",
  },
  {
    title: "Liability, service changes & termination",
    body: "Directional topics for uptime expectations, limitation of liability, and ending the agreement — details only in the published Terms.",
    chip: "To be finalized in the published Terms.",
  },
] as const;

const STEPS = [
  {
    title: "Evaluate the product",
    body: "Use Security (/security) and the homepage to understand governance and collaboration features before paperwork.",
  },
  {
    title: "Request paperwork",
    body: "Contact (/contact) with “Enterprise terms” or “MSA” — include company, seat estimate, and any must-have clauses your counsel requires.",
  },
  {
    title: "Privacy in parallel",
    body: "Data handling questions belong on Privacy (/privacy) / Contact with “Privacy” — don’t conflate ToS with privacy policy.",
  },
  {
    title: "Publication",
    body: "When final Terms ship, this page updates or links to the signed document; interim placeholders will be clearly marked obsolete.",
  },
] as const;

export default function TermsPage() {
  return (
    <MarketingPageShell
      layout="wide"
      eyebrow="Legal"
      title={
        <>
          Terms of <MarketingAccent>use</MarketingAccent>
        </>
      }
      lead="We’re drafting customer terms for Multiplayer AI — acceptable use, accounts, AI outputs, and liability limits. Until they’re published, this page states our direction and how to request enterprise paperwork."
      headerActions={
        <>
          <Link
            href="/contact"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Contact
          </Link>
          <Link
            href="/privacy"
            className={cn(
              buttonVariants({ size: "lg", variant: "outline" }),
              "outline-on-dark rounded-none font-semibold"
            )}
          >
            Privacy
          </Link>
        </>
      }
      cta={
        <PageCtaRow
          headline={
            <>
              Need enterprise <MarketingAccent>paperwork</MarketingAccent> before
              Terms are published?
            </>
          }
          primary={{ label: "Contact", href: "/contact" }}
          secondary={{ label: "Privacy", href: "/privacy" }}
          tertiary={{ label: "Back to home", href: "/" }}
          showHome={false}
        />
      }
    >
      <MarketingIntroSection title="Clear intent now — binding terms when counsel publishes them">
        <p className="page-body">
          Multiplayer AI is a collaboration layer for AI work: shared sessions,
          roles, checkpoints, Tool Mesh, and team memory. Using the product means
          agreeing — eventually — to customer terms that cover how accounts work,
          what “acceptable use” means for agents and tools, and how AI-generated
          outputs are treated.
        </p>
        <p className="page-body">
          This page is an <strong className="font-medium text-[var(--text)]">honest placeholder</strong>.
          It is <strong className="font-medium text-[var(--text)]">not</strong> a
          binding agreement and{" "}
          <strong className="font-medium text-[var(--text)]">not</strong> legal
          advice. We’re publishing structure so evaluators know what the full
          Terms will cover.
        </p>
        <p className="page-body">
          For enterprise MSAs, order forms, or interim paperwork, Contact us and
          say “Terms” or “Enterprise agreement.”
        </p>
        <p className="compliance-whisper mt-2">
          Status: Draft in progress · Not a binding Terms of Service · Contact for
          enterprise paperwork
        </p>
      </MarketingIntroSection>

      <section className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-24 sm:pt-8">
        <Container>
          <header className="max-w-[48rem]">
            <h2 className="page-h2">What the full Terms will address</h2>
            <p className="page-body mt-4">
              Directional topics for counsel — not clause text you can rely on
              today.
            </p>
          </header>
          <div className="mt-10">
            <MarketingFeatureGrid items={TOPICS} />
          </div>
        </Container>
      </section>

      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <header className="max-w-[42rem]">
            <h2 className="page-h2">How to handle Terms questions today</h2>
            <p className="page-body mt-4">
              Evaluate the product, then request paperwork — no fake “by using
              this site you agree” language here.
            </p>
          </header>
          <MarketingStepList steps={STEPS} />
        </Container>
      </section>

      <MarketingDarkBand
        title={
          <>
            Serious AI work needs clear rules of the{" "}
            <MarketingAccent>road</MarketingAccent>
          </>
        }
        body={
          <p>
            Agents that can call tools, pause on checkpoints, and leave audit
            trails create real operational and legal stakes. Our Terms will match
            that seriousness — without pretending a placeholder paragraph is a
            contract.
          </p>
        }
        footnote="No fake clause numbers · No invented governing law · No “by using this site you agree” binding language on this placeholder."
      />
    </MarketingPageShell>
  );
}
