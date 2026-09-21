"use client";

import Link from "next/link";
import { Separator } from "@/components/ui/separator";
import { Container } from "./container";
import { DemoFooterLink } from "./demo-dialog";

type FooterLink = { label: string; href: string; external?: boolean };

const PRODUCT: FooterLink[] = [
  { label: "Sessions", href: "/#work-session" },
  { label: "Checkpoints", href: "/#governance" },
  { label: "Branching", href: "/#capability-branching" },
  { label: "Team Memory", href: "/#team-memory" },
  { label: "Playbooks", href: "/#step-replay" },
  { label: "Analytics", href: "/#capability-analytics" },
];

const PLATFORM: FooterLink[] = [
  { label: "Tool Mesh", href: "/#capability-tool-mesh" },
  { label: "Agents", href: "/agents" },
  { label: "Roles & Permissions", href: "/#capability-roles" },
  { label: "API", href: "/platform/api" },
  { label: "Status", href: "/status" },
];

const RESOURCES: FooterLink[] = [
  { label: "Docs", href: "/docs" },
  { label: "Demo", href: "/#demo" },
  { label: "Blog", href: "/blog" },
  { label: "Changelog", href: "/changelog" },
  { label: "Security", href: "/security" },
];

const COMPANY: FooterLink[] = [
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
];

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  { title: "Product", links: PRODUCT },
  { title: "Platform", links: PLATFORM },
  { title: "Resources", links: RESOURCES },
  { title: "Company", links: COMPANY },
];

function FooterNavLink({ link }: { link: FooterLink }) {
  if (link.href === "/#demo") {
    return <DemoFooterLink />;
  }
  return (
    <Link
      href={link.href}
      className="footer-link"
      {...(link.external
        ? { target: "_blank", rel: "noopener noreferrer" }
        : {})}
    >
      {link.label}
    </Link>
  );
}

export function SiteFooter() {
  const twitter = process.env.NEXT_PUBLIC_TWITTER_URL?.trim();
  const linkedin = process.env.NEXT_PUBLIC_LINKEDIN_URL?.trim();
  const social = [
    twitter ? { label: "Twitter/X", href: twitter } : null,
    linkedin ? { label: "LinkedIn", href: linkedin } : null,
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <footer className="border-t border-black/5 bg-[var(--bg)]">
      <Container className="py-14 md:py-16">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div>
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex size-7 items-center justify-center rounded-md bg-[var(--accent)] text-xs font-bold text-white">
                M
              </span>
              <span className="footer-brand">Multiplayer AI</span>
            </Link>
            <p className="footer-tagline mt-4">
              The system of record for AI work — sessions, roles, checkpoints,
              branches, memory.
            </p>
            <p className="footer-status mt-4 flex items-center gap-2">
              <span className="size-2 shrink-0 rounded-full bg-emerald-500" />
              All systems operational
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {COLUMNS.map((col) => (
              <div key={col.title} className="min-w-0">
                <h3 className="footer-heading">{col.title}</h3>
                <ul className="mt-4 space-y-2.5">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      <FooterNavLink link={link} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <Separator className="mt-12 bg-black/[0.08]" />
        <div className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="footer-legal">© 2026 Multiplayer AI</p>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {social.map((s) => (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className="footer-legal hover:text-[var(--text)]"
              >
                {s.label}
              </a>
            ))}
            <Link href="/privacy" className="footer-legal hover:text-[var(--text)]">
              Privacy
            </Link>
            <Link href="/terms" className="footer-legal hover:text-[var(--text)]">
              Terms
            </Link>
          </nav>
        </div>
      </Container>

      <div className="footer-wordmark-band">
        <Container>
          <p className="footer-wordmark" aria-hidden>
            MULTIPLAYER
          </p>
        </Container>
      </div>
    </footer>
  );
}
