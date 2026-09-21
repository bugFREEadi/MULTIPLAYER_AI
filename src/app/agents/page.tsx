import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import { LandingNav } from "@/components/landing/landing-nav";
import { SiteFooter } from "@/components/landing/site-footer";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Agents",
  description:
    "Agents that work inside shared Multiplayer AI sessions — with roles, checkpoints, tool permissions, and a full event log.",
};

const BULLETS = [
  "Same session URL as your team",
  "Tool Mesh permissions per agent",
  "Checkpoints before risky actions",
  "Bring Claude/GPT/Gemini/Cursor/custom agents",
];

export default function AgentsPage() {
  return (
    <div className="landing min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <LandingNav />

      <main>
        <Container className="flex min-h-[calc(100vh-8rem)] flex-col justify-center pb-16 pt-28 sm:pb-20 sm:pt-32">
          <div className="mx-auto max-w-2xl">
            <p className="hl-eyebrow">Platform</p>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-[-0.03em] text-[var(--text)] sm:text-[2.75rem] sm:leading-[1.15]">
              Agents that work inside the{" "}
              <span className="hl-accent">session</span>
            </h1>
            <p className="mt-6 text-[17px] font-light leading-7 text-[var(--text-muted)] sm:text-lg sm:leading-8">
              In Multiplayer AI, agents aren’t private chat tabs — they run
              inside shared work sessions with roles, checkpoints, tool
              permissions, and a full event log. Specialized agents (research,
              code review, incident helpers, or your own) can co-pilot with
              humans, pause when policy says so, and leave decisions that the
              company can replay.
            </p>
            <ul className="mt-8 space-y-3">
              {BULLETS.map((item) => (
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
                href="/sign-up"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
                )}
              >
                Get started
              </Link>
            </div>
          </div>
        </Container>
      </main>

      <SiteFooter />
    </div>
  );
}
