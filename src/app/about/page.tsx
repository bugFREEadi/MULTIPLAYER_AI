import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import { LandingNav } from "@/components/landing/landing-nav";
import { SiteFooter } from "@/components/landing/site-footer";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "About",
  description:
    "About Multiplayer AI — collaborative AI infrastructure and the system of record for serious AI work.",
};

const BELIEFS = [
  "Collaboration should be the product, not a bolt-on share button",
  "High-stakes agent actions need human approval built into the loop",
  "Companies shouldn’t re-teach their AI every Monday",
];

export default function AboutPage() {
  return (
    <div className="landing min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <LandingNav />

      <main>
        <Container className="flex min-h-[calc(100vh-8rem)] flex-col justify-center pb-16 pt-28 sm:pb-20 sm:pt-32">
          <article className="mx-auto max-w-2xl">
            <p className="hl-eyebrow">Company</p>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-[-0.03em] sm:text-[2.75rem] sm:leading-[1.15]">
              About Multiplayer AI
            </h1>
            <p className="mt-6 text-[17px] font-light leading-7 text-[var(--text-muted)] sm:text-lg sm:leading-8">
              AI work today is single-player in a multiplayer world. We’re
              building the collaboration layer that makes AI as team-oriented as
              Google Docs, as structured as Jira, and as indispensable as Slack.
            </p>
            <p className="mt-5 text-[17px] font-light leading-7 text-[var(--text-muted)] sm:text-lg sm:leading-8">
              Multiplayer AI is collaborative AI infrastructure — shared sessions
              where humans and agents co-pilot live and async, with roles,
              enforceable checkpoints, branching, team memory, and full replay.
              We’re not another chat UI. We’re the system of record for serious
              AI work: decisions get a URL, an owner, and an audit trail.
            </p>

            <h2 className="mt-12 text-lg font-semibold tracking-[-0.02em] text-[var(--text)] sm:text-xl">
              What we believe
            </h2>
            <ul className="mt-5 space-y-3">
              {BELIEFS.map((item) => (
                <li
                  key={item}
                  className="flex gap-3 border-l-2 border-[var(--accent)] pl-4 text-[15px] leading-6 text-[var(--text-muted)] sm:text-base"
                >
                  {item}
                </li>
              ))}
            </ul>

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
                href="/#product"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
                )}
              >
                See the product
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
