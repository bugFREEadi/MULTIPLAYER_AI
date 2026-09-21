import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import { LandingNav } from "@/components/landing/landing-nav";
import { SiteFooter } from "@/components/landing/site-footer";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "Multiplayer AI privacy placeholder — full policy forthcoming. Not legal advice.",
};

export default function PrivacyPage() {
  return (
    <div className="landing min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <LandingNav />

      <main>
        <Container className="flex min-h-[calc(100vh-8rem)] flex-col justify-center pb-16 pt-28 sm:pb-20 sm:pt-32">
          <div className="mx-auto max-w-xl">
            <p className="hl-eyebrow">Legal</p>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-[-0.03em] sm:text-[2.5rem]">
              Privacy
            </h1>
            <p className="mt-5 text-[17px] font-light leading-7 text-[var(--text-muted)]">
              This privacy page is a placeholder. We’re drafting a full policy
              covering account data, session content, subprocessors, and
              retention. Until it’s published, contact us for privacy questions.
              This text is not legal advice and is not a final privacy policy.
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
                href="/contact"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
                )}
              >
                Contact
              </Link>
            </div>
          </div>
        </Container>
      </main>

      <SiteFooter />
    </div>
  );
}
