import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Container } from "./container";
import { ParticleCrown } from "./dissolve-edge";
import { LandingNav } from "./landing-nav";
import { SiteFooter } from "./site-footer";
import "./landing.css";

/** EB Garamond italic orange — same accent technique as the homepage. */
export function MarketingAccent({ children }: { children: ReactNode }) {
  return <span className="hl-accent">{children}</span>;
}

/** Outfit bold orange — alternate accent technique. */
export function MarketingAccentBold({ children }: { children: ReactNode }) {
  return <span className="hl-accent-bold">{children}</span>;
}

export type PageCtaLink = {
  label: string;
  href: string;
  variant?: "primary" | "outline" | "ghost";
};

export type PageCtaProps = {
  headline?: ReactNode;
  /** @deprecated use headline */
  title?: ReactNode;
  primary?: PageCtaLink;
  secondary?: PageCtaLink;
  tertiary?: PageCtaLink;
  /** Alt: Back to home + up to 2 contextual links */
  links?: PageCtaLink[];
  showHome?: boolean;
  homeHref?: string;
  homeLabel?: string;
  className?: string;
};

function CtaButton({
  link,
  fallbackVariant,
}: {
  link: PageCtaLink;
  fallbackVariant: "primary" | "outline" | "ghost";
}) {
  const variant = link.variant ?? fallbackVariant;

  if (variant === "ghost") {
    return (
      <Link href={link.href} className="page-cta-text-link">
        {link.label}
      </Link>
    );
  }

  if (variant === "outline") {
    return (
      <Link href={link.href} className="page-cta-outline">
        {link.label}
      </Link>
    );
  }

  return (
    <Link href={link.href} className="page-cta-primary">
      {link.label}
    </Link>
  );
}

/**
 * Closing CTA above the site footer — homepage closer energy.
 * Full-width cream band; headline at section H2 scale; outlined secondary.
 */
export function PageCtaRow({
  headline,
  title,
  primary,
  secondary,
  tertiary,
  links = [],
  showHome = true,
  homeHref = "/",
  homeLabel = "Back to home",
  className,
}: PageCtaProps) {
  const heading = headline ?? title;
  const useNamed = Boolean(primary || secondary || tertiary);

  return (
    <div className={cn("page-cta-block", className)}>
      {heading ? <p className="page-cta-title">{heading}</p> : null}
      <div className="page-cta-row">
        {useNamed ? (
          <>
            {primary ? (
              <CtaButton link={primary} fallbackVariant="primary" />
            ) : null}
            {secondary ? (
              <CtaButton link={secondary} fallbackVariant="outline" />
            ) : null}
            {tertiary ? (
              <CtaButton link={tertiary} fallbackVariant="ghost" />
            ) : showHome ? (
              <CtaButton
                link={{ label: homeLabel, href: homeHref, variant: "ghost" }}
                fallbackVariant="ghost"
              />
            ) : null}
          </>
        ) : (
          <>
            {showHome ? (
              <CtaButton
                link={{ label: homeLabel, href: homeHref, variant: "outline" }}
                fallbackVariant="outline"
              />
            ) : null}
            {links.slice(0, 2).map((link, i) => (
              <CtaButton
                key={link.href + link.label}
                link={link}
                fallbackVariant={i === 0 ? "primary" : "outline"}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Dark header band under nav — Fern particles on the BOTTOM edge,
 * dissolving downward into cream (homepage cards keep top particles).
 */
export function MarketingPageHeader({
  eyebrow,
  title,
  lead,
  actions,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="pt-24 sm:pt-28" data-hero-dark>
      <Container className="overflow-visible">
        <ParticleCrown
          height={88}
          tuck={2}
          edge="bottom"
          className="w-full"
        >
          <header className="page-header-band relative overflow-hidden rounded-none bg-[#0a0a0a]">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_80%_at_50%_120%,rgba(232,93,51,0.12),transparent_65%)]"
            />
            <div className="relative z-10 px-6 py-10 sm:px-10 sm:py-14 md:px-12 md:py-16">
              <p className="page-header-eyebrow">{eyebrow}</p>
              <h1 className="page-header-title mt-4 max-w-3xl">{title}</h1>
              {lead ? (
                <p className="page-header-lead mt-5 max-w-[42rem]">{lead}</p>
              ) : null}
              {actions ? (
                <div className="page-header-actions mt-7 flex flex-wrap items-center gap-3 sm:mt-8">
                  {actions}
                </div>
              ) : null}
            </div>
          </header>
        </ParticleCrown>
      </Container>
    </div>
  );
}

/** Cream section with homepage-matching vertical padding. */
export function MarketingSection({
  children,
  className,
  soft,
}: {
  children: ReactNode;
  className?: string;
  soft?: boolean;
}) {
  return (
    <section
      className={cn(
        "marketing-section",
        soft && "bg-[var(--bg-soft)]",
        className
      )}
    >
      <Container>{children}</Container>
    </section>
  );
}

/** Section H2 + optional intro. */
export function MarketingSectionHeader({
  title,
  intro,
  className,
}: {
  title: ReactNode;
  intro?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("max-w-[48rem]", className)}>
      <h2 className="page-h2">{title}</h2>
      {intro ? <p className="page-section-intro mt-5">{intro}</p> : null}
    </header>
  );
}

/**
 * Shared marketing page shell.
 * Nav → dark header → bottom particles into cream → body → PageCtaRow → footer.
 */
export function MarketingPageShell({
  eyebrow,
  title,
  lead,
  headerActions,
  children,
  cta,
  layout = "narrow",
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  headerActions?: ReactNode;
  children?: ReactNode;
  /** Prefer `<PageCtaRow … />`. */
  cta?: ReactNode;
  layout?: "narrow" | "wide";
}) {
  return (
    <div className="landing min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <LandingNav />

      <MarketingPageHeader
        eyebrow={eyebrow}
        title={title}
        lead={lead}
        actions={headerActions}
      />

      <main>
        {layout === "wide" ? (
          children
        ) : (
          <Container className="pb-16 pt-12 sm:pb-20 sm:pt-16">
            <div className="mx-auto w-full max-w-xl">{children}</div>
          </Container>
        )}
        {cta ? (
          <div className="page-cta-band">
            <Container>
              <div className="page-cta-band__inner">{cta}</div>
            </Container>
          </div>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}

/** @deprecated alias */
export const InternalPageLayout = MarketingPageShell;
