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
  title: "Security",
  description:
    "Security & governance for Multiplayer AI — roles, checkpoints, immutable event logs, and org-scoped data boundaries.",
};

const FEATURES = [
  {
    title: "Roles that match real teams",
    body: "Owner, Pilot, Co-Pilot, Reviewer, Observer, Auditor. Clear permissions so not everyone can drive the agent or resolve a checkpoint.",
  },
  {
    title: "Checkpoints that actually enforce",
    body: "Policies pause the agent before production tool calls, spend thresholds, PII access, or custom rules. The right role approves, rejects, or modifies — with context.",
  },
  {
    title: "Immutable event log",
    body: "Messages, tool calls, approvals, branches, and merges are recorded and replayable for audits and post-mortems.",
  },
  {
    title: "Data boundaries",
    body: "Org-scoped memory and session context. Guest/partner access can be sandboxed so collaboration doesn’t mean oversharing.",
  },
] as const;

const STEPS = [
  {
    title: "Policy match",
    body: "A tool call, keyword, budget, or manual rule matches an org policy.",
  },
  {
    title: "Session pauses",
    body: "The agent stops. A checkpoint card appears with full context for the approver.",
  },
  {
    title: "Human resolves",
    body: "The required role approves, rejects, or modifies. Reviewers cannot bypass Owner/VP rules.",
  },
  {
    title: "Audit remains",
    body: "The decision is written to the event log — who acted, when, and why — available for replay later.",
  },
] as const;

export default function SecurityPage() {
  return (
    <MarketingPageShell
      layout="wide"
      eyebrow="Resources"
      title={
        <>
          Security &amp; <MarketingAccent>governance</MarketingAccent>
        </>
      }
      lead="Multiplayer AI treats serious AI work as something that must be controlled, visible, and replayable — not a private chat that disappears into Slack."
      headerActions={
        <>
          <Link
            href="/sign-up"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Get started
          </Link>
          <Link
            href="/#governance"
            className={cn(
              buttonVariants({ size: "lg", variant: "outline" }),
              "outline-on-dark rounded-none font-semibold"
            )}
          >
            See governance
          </Link>
        </>
      }
      cta={
        <PageCtaRow
          headline={
            <>
              Need a <MarketingAccent>governed</MarketingAccent> place for
              serious AI work?
            </>
          }
          primary={{ label: "Get started", href: "/sign-up" }}
          secondary={{ label: "Contact", href: "/contact" }}
          tertiary={{ label: "See governance", href: "/#governance" }}
          showHome={false}
        />
      }
    >
      <MarketingIntroSection title="Governance built into the agent loop — not a slide deck after the fact">
        <p className="page-body">
          Most AI tools bolt “sharing” onto a personal chat. Approvals happen in
          email. Risky tool calls either never get checked or get checked too
          late. Multiplayer AI puts roles, policies, and an immutable event log
          underneath every session so control is part of how work runs — not a
          retrospective audit scramble.
        </p>
        <p className="page-body">
          Security here means four questions answered in the product: who can
          pilot, what can run without approval, what gets recorded, and how
          guests stay sandboxed. The loop matches what you see on the homepage
          governance mock — policy → checkpoint → approve → audit — every time a
          high-stakes action appears.
        </p>
        <p className="page-body">
          That design keeps teams fast while giving leaders and reviewers a
          durable trail. Checkpoints aren’t a PDF; they’re a hard pause with a
          named role on the other side.
        </p>
      </MarketingIntroSection>

      <section className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-24 sm:pt-8">
        <Container>
          <MarketingFeatureGrid items={FEATURES} />
          <p className="mt-8 text-[14px]">
            <Link
              href="/help/roles"
              className="font-medium text-[var(--accent)] underline-offset-4 hover:underline"
            >
              See full roles and permissions →
            </Link>
          </p>
        </Container>
      </section>

      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <header className="max-w-[42rem]">
            <h2 className="page-h2">How a risky action gets stopped</h2>
            <p className="page-body mt-4">
              From policy match to durable audit — the same path every time.
            </p>
          </header>
          <MarketingStepList steps={STEPS} />
        </Container>
      </section>

      <MarketingDarkBand
        title={
          <>
            Built for teams where AI mistakes are{" "}
            <MarketingAccent>expensive</MarketingAccent>
          </>
        }
        body={
          <p>
            Fintech, compliance-heavy orgs, incident response, and legal reviews
            need more than “trust the model.” Multiplayer AI gives leaders
            visibility — checkpoint rates, interventions, cost — without joining
            every session. Guests and auditors can be present without taking the
            wheel.
          </p>
        }
        footnote="SOC 2 roadmap · GDPR-ready posture · SSO / SCIM (enterprise) — program details expand as certifications land."
      />
    </MarketingPageShell>
  );
}
