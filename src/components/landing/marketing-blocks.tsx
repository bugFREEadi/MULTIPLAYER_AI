import type { ReactNode } from "react";
import { Container } from "./container";
import {
  ParticleCrown,
  ProceduralSquareParticles,
} from "./dissolve-edge";
import { MarketingAccent } from "./marketing-page-shell";

/** Homepage-style dark feature card with Fern particle crown. */
export function MarketingFeatureCard({
  title,
  body,
  chip,
}: {
  title: string;
  body: string;
  chip?: string;
}) {
  return (
    <div className="page-feature-card">
      <div className="relative w-full overflow-visible">
        <ProceduralSquareParticles height={88} tuck={2} />
        <div className="page-feature-card__well">
          <h3 className="page-feature-card__title">{title}</h3>
          <p className="page-feature-card__body">{body}</p>
          {chip ? (
            <p className="mt-4 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
              {chip}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function MarketingFeatureGrid({
  items,
}: {
  items: readonly { title: string; body: string; chip?: string }[];
}) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {items.map((f) => (
        <MarketingFeatureCard key={f.title} {...f} />
      ))}
    </div>
  );
}

export function MarketingStepList({
  steps,
}: {
  steps: readonly { title: string; body: string }[];
}) {
  return (
    <ol className="mt-12 grid list-none gap-4 p-0 md:grid-cols-2 md:gap-5">
      {steps.map((s, i) => (
        <li key={s.title} className="page-step-card">
          <span className="control-num tabular-nums text-[var(--accent)]">
            {String(i + 1).padStart(2, "0")}
          </span>
          <h3 className="step-title mt-1.5">{s.title}</h3>
          <p className="step-body mt-2.5 !max-w-none">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}

export function MarketingDarkBand({
  title,
  body,
  footnote,
  accentWord,
}: {
  title: ReactNode;
  body: ReactNode;
  footnote?: string;
  /** Wrap this substring in MarketingAccent if title is a plain string. */
  accentWord?: string;
}) {
  const heading =
    typeof title === "string" && accentWord && title.includes(accentWord) ? (
      <>
        {title.split(accentWord)[0]}
        <MarketingAccent>{accentWord}</MarketingAccent>
        {title.split(accentWord).slice(1).join(accentWord)}
      </>
    ) : (
      title
    );

  return (
    <section className="pb-8 pt-4 sm:pb-12">
      <Container className="overflow-visible">
        <ParticleCrown height={88} tuck={2}>
          <div className="page-dark-band relative overflow-hidden rounded-none px-6 py-12 sm:px-10 sm:py-16 md:px-12">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_80%_0%,rgba(232,93,51,0.14),transparent_60%)]"
            />
            <div className="relative z-10 max-w-2xl">
              <h2 className="page-h2">{heading}</h2>
              <div className="page-body mt-5 space-y-4">{body}</div>
              {footnote ? (
                <p className="compliance-whisper mt-8">{footnote}</p>
              ) : null}
            </div>
          </div>
        </ParticleCrown>
      </Container>
    </section>
  );
}

export function MarketingIntroSection({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="marketing-intro-section">
      <Container>
        <h2 className="page-h2 max-w-[48rem]">{title}</h2>
        <div className="marketing-intro-body mt-5 space-y-5 max-w-[48rem]">
          {children}
        </div>
      </Container>
    </section>
  );
}
