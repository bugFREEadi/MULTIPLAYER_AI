import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ContactMailtoForm } from "@/components/landing/contact-mailto-form";
import { Container } from "@/components/landing/container";
import { LandingNav } from "@/components/landing/landing-nav";
import { SiteFooter } from "@/components/landing/site-footer";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contact Multiplayer AI — questions, walkthroughs, and security reviews.",
};

export default function ContactPage() {
  // Set NEXT_PUBLIC_CONTACT_EMAIL in env (see .env.example).
  // Placeholder example only — do not treat as a live inbox:
  //   hello@multiplayer.ai
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null;

  return (
    <div className="landing min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <LandingNav />

      <main>
        <Container className="pb-20 pt-28 sm:pb-24 sm:pt-32">
          <div className="mx-auto max-w-xl">
            <p className="hl-eyebrow">Company</p>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-[-0.03em] sm:text-[2.75rem]">
              Contact
            </h1>
            <p className="mt-6 text-[17px] font-light leading-7 text-[var(--text-muted)] sm:text-lg sm:leading-8">
              Questions about Multiplayer AI, a walkthrough, or security review
              — reach out.
            </p>

            <div className="mt-8">
              {email ? (
                <a
                  href={`mailto:${email}`}
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
                  )}
                >
                  Email {email}
                </a>
              ) : (
                <div
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "pointer-events-none rounded-none border border-[var(--border)] bg-[var(--bg-soft)] font-semibold text-[var(--text-faint)] opacity-80 shadow-none"
                  )}
                  aria-disabled
                >
                  Set NEXT_PUBLIC_CONTACT_EMAIL
                </div>
              )}
            </div>

            <div className="mt-12 border-t border-[var(--border)] pt-10">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--text)]">
                Email us directly
              </h2>
              <div className="mt-5">
                <ContactMailtoForm to={email} />
              </div>
            </div>

            <nav className="mt-12 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
              <Link href="/about" className="footer-link">
                About
              </Link>
              <Link href="/security" className="footer-link">
                Security
              </Link>
              <Link href="/" className="footer-link">
                Home
              </Link>
            </nav>
          </div>
        </Container>
      </main>

      <SiteFooter />
    </div>
  );
}
