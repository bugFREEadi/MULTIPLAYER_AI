import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import { LandingNav } from "@/components/landing/landing-nav";
import { SiteFooter } from "@/components/landing/site-footer";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Security",
  description:
    "Security & governance for Multiplayer AI — roles, checkpoints, immutable event logs, and org-scoped data boundaries.",
};

const SECTIONS = [
  {
    title: "Roles & permissions",
    body: "Every session has clear roles — Owner, Pilot, Co-Pilot, Reviewer, Observer, Auditor — so not everyone can drive the agent or approve risky actions.",
  },
  {
    title: "Checkpoints",
    body: "Policies can pause the agent before production tool calls, spend thresholds, PII access, or custom rules. The right role approves, rejects, or modifies — with context attached.",
  },
  {
    title: "Immutable event log",
    body: "Messages, tool calls, approvals, branches, and merges are recorded in an event log you can scrub and replay for audits and post-mortems.",
  },
  {
    title: "Data boundaries",
    body: "Memory and session context are org-scoped. Guest and partner access can be sandboxed so collaboration doesn’t mean oversharing.",
  },
] as const;

export default function SecurityPage() {
  return (
    <div className="landing min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <LandingNav />

      <main>
        <Container className="pb-20 pt-28 sm:pb-24 sm:pt-32">
          <article className="mx-auto max-w-2xl">
            <p className="hl-eyebrow">Resources</p>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-[-0.03em] sm:text-[2.75rem] sm:leading-[1.15]">
              Security &amp; governance
            </h1>
            <p className="mt-6 text-[17px] font-light leading-7 text-[var(--text-muted)] sm:text-lg sm:leading-8">
              Multiplayer AI treats serious AI work as something that must be
              controlled, visible, and replayable — not a private chat that
              disappears into Slack.
            </p>

            <div className="mt-12 space-y-10">
              {SECTIONS.map((s) => (
                <section key={s.title}>
                  <h2 className="text-lg font-semibold tracking-[-0.02em] text-[var(--text)] sm:text-xl">
                    {s.title}
                  </h2>
                  <p className="mt-3 text-[16px] font-light leading-7 text-[var(--text-muted)]">
                    {s.body}
                  </p>
                </section>
              ))}
            </div>

            <p className="mt-12 border-t border-[var(--border)] pt-8 text-[14px] font-light leading-6 text-[var(--text-faint)]">
              SOC 2 roadmap · GDPR-ready posture · SSO / SCIM (enterprise) —
              program details will expand here as certifications land.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className={cn(
                  buttonVariants({ size: "lg", variant: "outline" }),
                  "rounded-none border-[var(--border)] bg-transparent font-semibold text-[var(--text)] hover:bg-black/5"
                )}
              >
                Back to home
              </Link>
              <Link
                href="/#governance"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
                )}
              >
                See governance
              </Link>
              <Link
                href="/contact"
                className={cn(
                  buttonVariants({ size: "lg", variant: "ghost" }),
                  "rounded-none font-semibold text-[var(--text-muted)] hover:bg-black/5 hover:text-[var(--text)]"
                )}
              >
                Contact
              </Link>
            </div>
          </article>
        </Container>
      </main>

      <SiteFooter />
    </div>
  );
}
