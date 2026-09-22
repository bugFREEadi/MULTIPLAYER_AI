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
  title: "About",
  description:
    "About Multiplayer AI — collaborative AI infrastructure and the system of record for serious AI work.",
};

const FEATURES = [
  {
    title: "Session as the primitive",
    body: "One URL. Multiple humans + agents. Live presence and async handoffs.",
  },
  {
    title: "Governance without friction",
    body: "Checkpoints and roles baked into the loop, not a PDF policy nobody enforces.",
  },
  {
    title: "Branching for AI reasoning",
    body: "Explore alternatives in parallel; merge the winner; keep proof of what you rejected.",
  },
  {
    title: "Memory that compounds",
    body: "Curated, scoped facts with citations so the org doesn’t re-teach itself every Monday.",
  },
] as const;

const BELIEFS = [
  {
    title: "Collaboration is the product",
    body: "Sharing shouldn’t be an afterthought on a single-player tool.",
  },
  {
    title: "High-stakes actions need humans in the loop",
    body: "Production, spend, and PII deserve enforceable pauses.",
  },
  {
    title: "Institutions need memory",
    body: "Successful work should become playbooks and cited decisions, not lost Slack threads.",
  },
  {
    title: "Model-agnostic by design",
    body: "Bring Claude, GPT, Gemini, Cursor, or custom agents — govern them in one place.",
  },
] as const;

export default function AboutPage() {
  return (
    <MarketingPageShell
      layout="wide"
      eyebrow="Company"
      title={
        <>
          The collaboration layer for{" "}
          <MarketingAccent>AI work</MarketingAccent>
        </>
      }
      lead="AI work today is single-player in a multiplayer world. We’re building the layer that makes AI as team-oriented as Google Docs, as structured as Jira, and as indispensable as Slack."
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
          headline="Want to see how shared AI work should feel?"
          primary={{ label: "Get started", href: "/sign-up" }}
          secondary={{ label: "Contact", href: "/contact" }}
          tertiary={{ label: "Security", href: "/security" }}
          showHome={false}
        />
      }
    >
      <MarketingIntroSection title="Not another chat UI — a system of record">
        <p className="page-body">
          People open Claude or ChatGPT alone, then paste answers into Slack or
          Docs. Teammates restart context from zero. Legal screenshots a chat for
          approval. Long-running agents leave opaque transcripts.
        </p>
        <p className="page-body">
          Multiplayer AI is collaborative AI infrastructure: shared sessions
          where humans and agents co-pilot live and async — with roles,
          enforceable checkpoints, branching, team memory, and full replay.
          Decisions get a URL, an owner, and an audit trail.
        </p>
        <p className="page-body">
          We’re making collaboration the system of record for AI work — not a
          bolt-on share button on a personal assistant.
        </p>
      </MarketingIntroSection>

      <section className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-24 sm:pt-8">
        <Container>
          <MarketingFeatureGrid items={FEATURES} />
        </Container>
      </section>

      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <header className="max-w-[42rem]">
            <h2 className="page-h2">What we believe</h2>
            <p className="page-body mt-4">
              Four commitments that shape every product decision.
            </p>
          </header>
          <MarketingStepList steps={BELIEFS} />
        </Container>
      </section>

      <MarketingDarkBand
        title={
          <>
            Why <MarketingAccent>now</MarketingAccent>
          </>
        }
        body={
          <>
            <p>
              Long-running agents are real. Teams use AI for serious work. The
              collaboration layer is still empty — incumbents add sharing as a
              feature; we’re building the workspace where AI work becomes
              organizational capability.
            </p>
            <p className="text-[var(--text-faint)]">
              No fake founding myth, no invented headcount, no stock photos of
              “the team.”
            </p>
          </>
        }
      />
    </MarketingPageShell>
  );
}
