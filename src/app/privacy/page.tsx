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
  title: "Privacy",
  description:
    "Multiplayer AI privacy placeholder — drafting a full policy covering accounts, sessions, memory, and subprocessors. Not legal advice; not a binding privacy policy.",
};

const TOPICS = [
  {
    title: "Accounts & identity",
    body: "What we collect to create and secure accounts (e.g. name, email, auth provider data via Clerk), and how org membership maps to access.",
    chip: "To be finalized in the published policy.",
  },
  {
    title: "Session content & event logs",
    body: "Messages, tool calls, checkpoints, branches, and replay artifacts created inside shared sessions — and the principle that session data is organizational work product, not a private chat silo.",
    chip: "To be finalized in the published policy.",
  },
  {
    title: "Memory & playbooks",
    body: "Curated team memory and cited decisions: what may be stored, how scope (org / project) should work, and how deletion or export requests will be handled once formalized.",
    chip: "To be finalized in the published policy.",
  },
  {
    title: "Subprocessors & retention",
    body: "Infrastructure and AI providers that process data on our behalf, plus retention/deletion direction — published in the final policy, not guessed here.",
    chip: "To be finalized in the published policy.",
  },
] as const;

const STEPS = [
  {
    title: "Read Security",
    body: "Product controls (roles, checkpoints, event log, guest sandboxes) live on /security. Privacy policy ≠ product governance, but they’re related.",
  },
  {
    title: "Contact us",
    body: "Use /contact with subject “Privacy” (or mailto). Include your company, region, and whether you need a DPA discussion later.",
  },
  {
    title: "Enterprise paperwork",
    body: "For security questionnaires or interim assurances, say so explicitly — we’ll route to the right follow-up.",
  },
  {
    title: "Watch for publication",
    body: "When the final policy ships, this page will be replaced or linked to the counsel-approved document. Changelog may note the update.",
  },
] as const;

export default function PrivacyPage() {
  return (
    <MarketingPageShell
      layout="wide"
      eyebrow="Legal"
      title={
        <>
          Privacy &amp; <MarketingAccent>data</MarketingAccent>
        </>
      }
      lead="We’re drafting a full privacy policy for Multiplayer AI — covering accounts, session content, memory, subprocessors, and retention. Until counsel publishes the final version, this page explains our direction and how to reach us."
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
            href="/security"
            className={cn(
              buttonVariants({ size: "lg", variant: "outline" }),
              "outline-on-dark rounded-none font-semibold"
            )}
          >
            Security
          </Link>
        </>
      }
      cta={
        <PageCtaRow
          headline={
            <>
              Need a <MarketingAccent>privacy</MarketingAccent> answer before
              the full policy ships?
            </>
          }
          primary={{ label: "Contact", href: "/contact" }}
          secondary={{ label: "Security", href: "/security" }}
          tertiary={{ label: "Terms", href: "/terms" }}
          showHome={false}
        />
      }
    >
      <MarketingIntroSection title="A placeholder with a clear destination — not a fake policy">
        <p className="page-body">
          Multiplayer AI is built for shared AI work: humans and agents in the
          same session, with roles, checkpoints, and an event log. That product
          shape creates real privacy questions — who can see a session, what gets
          stored as team memory, how long logs persist, and what vendors touch
          the data.
        </p>
        <p className="page-body">
          This page is an <strong className="font-medium text-[var(--text)]">honest placeholder</strong>.
          It is <strong className="font-medium text-[var(--text)]">not</strong> a
          final privacy policy and{" "}
          <strong className="font-medium text-[var(--text)]">not</strong> legal
          advice. We’re publishing structure and intent so buyers, security
          reviewers, and teammates know what to expect while the formal document
          is drafted.
        </p>
        <p className="page-body">
          If you need answers before the full policy ships, email us from Contact
          and say “Privacy.” We’ll route the request.
        </p>
        <p className="compliance-whisper mt-2">
          Status: Draft in progress · Not a binding privacy policy · Contact for
          interim questions
        </p>
      </MarketingIntroSection>

      <section className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-24 sm:pt-8">
        <Container>
          <header className="max-w-[48rem]">
            <h2 className="page-h2">
              What the full privacy policy will address
            </h2>
            <p className="page-body mt-4">
              Topic areas for the counsel-approved document — not claims of
              current policy text.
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
            <h2 className="page-h2">How to get a privacy answer today</h2>
            <p className="page-body mt-4">
              Four honest paths until the published policy exists.
            </p>
          </header>
          <MarketingStepList steps={STEPS} />
        </Container>
      </section>

      <MarketingDarkBand
        title={
          <>
            Built for teams that treat AI work as company{" "}
            <MarketingAccent>data</MarketingAccent>
          </>
        }
        body={
          <p>
            Shared sessions, memory, and audit trails only work if privacy
            expectations are clear. We’re designing Multiplayer AI so org
            boundaries, guest access, and replayability are first-class — and the
            privacy policy will document how that data is handled once counsel
            signs off.
          </p>
        }
        footnote="No invented subprocessors list · No fake GDPR checklist · No “we never store X” claims until verified."
      />
    </MarketingPageShell>
  );
}
