import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import { ContactMailtoForm } from "@/components/landing/contact-mailto-form";
import {
  MarketingDarkBand,
  MarketingFeatureGrid,
  MarketingIntroSection,
} from "@/components/landing/marketing-blocks";
import {
  MarketingAccent,
  MarketingPageShell,
  PageCtaRow,
} from "@/components/landing/marketing-page-shell";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contact Multiplayer AI — product walkthroughs, security reviews, partnerships, and early API interest.",
};

const contactEmail =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null;

const REASONS = [
  {
    title: "Product walkthrough",
    body: "See shared sessions, roles, and checkpoints with your use case in mind.",
    chip: "Subject: Walkthrough",
  },
  {
    title: "Security & enterprise",
    body: "Ask about event logs, guest sandboxes, SSO/SCIM roadmap, and data boundaries.",
    chip: "Subject: Security review",
  },
  {
    title: "Early API access",
    body: "Public API docs aren’t out yet; tell us if you need programmatic access later.",
    chip: "Subject: API access",
  },
  {
    title: "Partnerships & press",
    body: "General inquiries and collaboration ideas.",
    chip: "Subject: Partnerships",
  },
] as const;

function mailtoHref(subject?: string) {
  if (!contactEmail) return null;
  if (!subject) return `mailto:${contactEmail}`;
  return `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}`;
}

export default function ContactPage() {
  const emailHref = mailtoHref();
  const walkthroughHref = mailtoHref("Walkthrough");

  return (
    <MarketingPageShell
      layout="wide"
      eyebrow="Company"
      title={
        <>
          Let’s talk about <MarketingAccent>governed</MarketingAccent> AI work
        </>
      }
      lead="Questions about Multiplayer AI, a walkthrough for your team, or a security review — reach out. We’ll get back as soon as we can."
      headerActions={
        <>
          {emailHref ? (
            <a
              href={emailHref}
              className={cn(
                buttonVariants({ size: "lg" }),
                "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
              )}
            >
              Email us
            </a>
          ) : (
            <span
              className={cn(
                buttonVariants({ size: "lg" }),
                "pointer-events-none rounded-none bg-[var(--accent)]/40 font-semibold text-white"
              )}
              title="Set NEXT_PUBLIC_CONTACT_EMAIL"
            >
              Set NEXT_PUBLIC_CONTACT_EMAIL
            </span>
          )}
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
          headline="Prefer to explore first?"
          primary={{ label: "Get started", href: "/sign-up" }}
          secondary={{ label: "Security", href: "/security" }}
          showHome={false}
        />
      }
    >
      <MarketingIntroSection title="Who this contact page is for">
        <p className="page-body">
          Engineering and product leads evaluating collaborative AI. Security and
          compliance reviewing checkpoints and audit trails. Partners who want a
          scoped demo or walkthrough.
        </p>
        <p className="page-body">
          Prefer email as the source of truth until a real form backend exists.
          The optional form below opens your mail client with a drafted message —
          it does not POST to an API or show a fake success toast.
        </p>
        <p className="page-body">
          Include enough context that we can route you correctly: team size,
          tools you already use, and whether you need guest or client sessions.
        </p>
      </MarketingIntroSection>

      <section className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-24 sm:pt-8">
        <Container>
          <MarketingFeatureGrid items={REASONS} />
        </Container>
      </section>

      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <header className="max-w-[42rem]">
            <h2 className="page-h2">How to reach us</h2>
            <p className="page-body mt-4">
              Three honest paths — no phone number, no fake office address, no
              chat widget.
            </p>
          </header>

          <div className="mt-12 grid gap-5 lg:grid-cols-2">
            <ol className="grid list-none gap-4 p-0">
              <li className="page-step-card">
                <span className="control-num tabular-nums text-[var(--accent)]">
                  01
                </span>
                <h3 className="step-title mt-1.5">Email</h3>
                <p className="step-body mt-2.5 !max-w-none">
                  Primary path.{" "}
                  {contactEmail ? (
                    <>
                      Write to{" "}
                      <a
                        href={emailHref!}
                        className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                      >
                        {contactEmail}
                      </a>
                      .
                    </>
                  ) : (
                    <>
                      Set{" "}
                      <code className="text-[13px] text-[var(--text)]">
                        NEXT_PUBLIC_CONTACT_EMAIL
                      </code>{" "}
                      to enable mailto.
                    </>
                  )}
                </p>
                {emailHref ? (
                  <a
                    href={walkthroughHref ?? emailHref}
                    className={cn(
                      buttonVariants({ size: "default" }),
                      "mt-5 rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
                    )}
                  >
                    Email us
                  </a>
                ) : null}
              </li>

              <li className="page-step-card">
                <span className="control-num tabular-nums text-[var(--accent)]">
                  03
                </span>
                <h3 className="step-title mt-1.5">Useful links</h3>
                <ul className="mt-4 space-y-2.5 text-[15px] leading-6 text-[var(--text-muted)]">
                  <li>
                    <Link
                      href="/security"
                      className="font-medium text-[var(--text)] underline-offset-2 hover:text-[var(--accent)] hover:underline"
                    >
                      Security
                    </Link>
                    <span className="text-[var(--text-faint)]">
                      {" "}
                      — roles, checkpoints, audit
                    </span>
                  </li>
                  <li>
                    <Link
                      href="/about"
                      className="font-medium text-[var(--text)] underline-offset-2 hover:text-[var(--accent)] hover:underline"
                    >
                      About
                    </Link>
                    <span className="text-[var(--text-faint)]">
                      {" "}
                      — why we’re building this
                    </span>
                  </li>
                  <li>
                    <Link
                      href="/status"
                      className="font-medium text-[var(--text)] underline-offset-2 hover:text-[var(--accent)] hover:underline"
                    >
                      Status
                    </Link>
                    <span className="text-[var(--text-faint)]">
                      {" "}
                      — uptime when published
                    </span>
                  </li>
                </ul>
              </li>
            </ol>

            <div className="page-step-card">
              <span className="control-num tabular-nums text-[var(--accent)]">
                02
              </span>
              <h3 className="step-title mt-1.5">Optional form</h3>
              <div className="mt-4">
                <ContactMailtoForm to={contactEmail} />
              </div>
            </div>
          </div>
        </Container>
      </section>

      <MarketingDarkBand
        title={
          <>
            What happens <MarketingAccent>next</MarketingAccent>
          </>
        }
        body={
          <p>
            We read every note. For demos and security reviews, include your team
            size, tools you already use (Claude/Cursor/etc.), and whether you
            need guest/client sessions. For enterprise, mention SSO or compliance
            requirements up front so we can route correctly.
          </p>
        }
      />
    </MarketingPageShell>
  );
}
