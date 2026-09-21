import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "./container";
import { LandingNav } from "./landing-nav";
import { SiteFooter } from "./site-footer";

/**
 * Shared cream “Coming soon” shell for marketing stub routes.
 * Reuse for Docs, Blog, Changelog, Status, Privacy, Terms, API, etc.
 */
export function ComingSoon({
  title,
  eyebrow = "Coming soon",
  description = "This page is on the way. We’re shipping the product first — documentation and supporting surfaces follow.",
  note,
}: {
  title: string;
  eyebrow?: string;
  description?: string;
  /** Optional secondary line under the body (e.g. early-access hint). */
  note?: string;
}) {
  return (
    <div className="landing min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <LandingNav />

      <main>
        <Container className="flex min-h-[calc(100vh-8rem)] flex-col justify-center pb-16 pt-28 sm:pb-20 sm:pt-32">
          <div className="mx-auto max-w-xl">
            <p className="hl-eyebrow">{eyebrow}</p>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-[-0.03em] sm:text-[2.5rem]">
              {title}
            </h1>
            <p className="mt-5 text-[17px] font-light leading-7 text-[var(--text-muted)]">
              {description}
            </p>
            {note ? (
              <p className="mt-4 text-[15px] font-light leading-6 text-[var(--text-faint)]">
                {note}
              </p>
            ) : null}
            <Link
              href="/"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "mt-10 inline-flex rounded-none border-[var(--border)] bg-transparent font-semibold text-[var(--text)] hover:bg-black/5"
              )}
            >
              Back to home
            </Link>
          </div>
        </Container>
      </main>

      <SiteFooter />
    </div>
  );
}

/** @deprecated Use ComingSoon — kept for older stub imports. */
export const ComingSoonPage = ComingSoon;
