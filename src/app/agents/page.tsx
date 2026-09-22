import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Container } from "@/components/landing/container";
import {
  ParticleCrown,
  ProceduralSquareParticles,
} from "@/components/landing/dissolve-edge";
import {
  MarketingAccent,
  MarketingPageShell,
  PageCtaRow,
} from "@/components/landing/marketing-page-shell";

export const metadata: Metadata = {
  title: "Agents",
  description:
    "Agents that work inside shared Multiplayer AI sessions — with roles, checkpoints, tool permissions, and a full event log.",
};

const FEATURES = [
  {
    title: "Same session, same rules",
    body: "Agents join the same session URL as your team. Presence, suggestions, and handoffs work identically whether the participant is human or AI.",
  },
  {
    title: "Scoped tool access",
    body: "Every agent’s Tool Mesh permissions are explicit: allowed, restricted, or requires-checkpoint, per tool, per agent — never a blanket API key with unlimited reach.",
  },
  {
    title: "Checkpoints before risk",
    body: "An agent attempting a production action, a large spend, or a PII-adjacent operation pauses automatically until the right role approves.",
  },
  {
    title: "Bring your own model",
    body: "Claude, GPT, Gemini, Cursor, or a custom in-house agent — the governance layer doesn’t care which model is behind the session.",
  },
] as const;

const STEPS = [
  {
    title: "Assigned",
    body: "An agent is attached to a session, either by a human pilot or as part of a delegation chain from a stated goal.",
  },
  {
    title: "Acting",
    body: "The agent reads the event log, responds, and can invoke tools within its permitted scope, streamed live to every participant.",
  },
  {
    title: "Pausing",
    body: "If an action matches a policy, the agent stops. A checkpoint appears with full context; the required role resolves it.",
  },
  {
    title: "Remembered",
    body: "What the agent did, decided, and was told persists as team memory, available (with citations) to future sessions.",
  },
] as const;

export default function AgentsPage() {
  return (
    <MarketingPageShell
      layout="wide"
      eyebrow="Platform"
      title={
        <>
          Agents that work inside the{" "}
          <MarketingAccent>session</MarketingAccent>
        </>
      }
      lead="In Multiplayer AI, agents aren’t private chat tabs — they run inside shared work sessions with roles, checkpoints, tool permissions, and a full event log."
      headerActions={
        <>
          <Link
            href="/sign-up"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Get started
          </Link>
          <Link
            href="/#product"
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
          showHome={false}
          title="Ready to give your agents a governed place to work?"
          links={[
            { href: "/sign-up", label: "Get started", variant: "primary" },
            { href: "/#product", label: "See the product", variant: "outline" },
          ]}
        />
      }
    >
      {/* §1 Expanded intro */}
      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <div className="mx-auto max-w-2xl">
            <h2 className="page-h2">
              Not another AI assistant — a governed participant
            </h2>
            <div className="mt-6 space-y-5">
              <p className="page-body">
                Most “AI agents” today operate as isolated, ungoverned
                processes — a script running somewhere, a bot with broad
                permissions, or a chat session only one person can see. When
                something goes wrong, the trail is a private transcript and a
                shrug.
              </p>
              <p className="page-body">
                In Multiplayer AI, an agent is a first-class session
                participant: it has a role, it can be paused by policy, its
                actions are logged the same way a human’s are, and its context
                can be shared or restricted like any other collaborator.
              </p>
              <p className="page-body">
                That means specialized agents — research, code review, incident
                helpers, or your own — can co-pilot with humans without
                becoming mystery automation nobody remembers deploying.
              </p>
            </div>
          </div>
        </Container>
      </section>

      {/* §2 Feature grid — homepage dark card + particle top */}
      <section className="bg-[var(--bg-soft)] pb-16 pt-4 sm:pb-24 sm:pt-8">
        <Container>
          <div className="grid gap-6 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.title} className="page-feature-card">
                <div className="relative w-full overflow-visible">
                  <ProceduralSquareParticles height={88} tuck={2} />
                  <div className="page-feature-card__well">
                    <h3 className="page-feature-card__title">{f.title}</h3>
                    <p className="page-feature-card__body">{f.body}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* §3 Numbered walkthrough */}
      <section className="landing-section !py-16 sm:!py-20">
        <Container>
          <header className="max-w-[42rem]">
            <h2 className="page-h2">How an agent behaves in a session</h2>
            <p className="page-body mt-4">
              From assignment to memory — the same loop humans already follow,
              with policy and audit built in.
            </p>
          </header>
          <ol className="mt-12 grid list-none gap-4 p-0 md:grid-cols-2 md:gap-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="page-step-card">
                <span className="control-num tabular-nums text-[var(--accent)]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="step-title mt-1.5">{s.title}</h3>
                <p className="step-body mt-2.5 !max-w-none">{s.body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* §4 Agent Fleet — dark band */}
      <section className="pb-8 pt-4 sm:pb-12">
        <Container className="overflow-visible">
          <ParticleCrown height={88} tuck={2}>
            <div className="page-dark-band relative overflow-hidden rounded-none px-6 py-12 sm:px-10 sm:py-16 md:px-12">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_80%_0%,rgba(232,93,51,0.14),transparent_60%)]"
              />
              <div className="relative z-10 max-w-2xl">
                <h2 className="page-h2">
                  One registry for every agent your org{" "}
                  <MarketingAccent>runs</MarketingAccent>
                </h2>
                <p className="page-body mt-5">
                  As teams add more specialized agents — a research agent, a
                  code reviewer, an incident responder — Agent Fleet gives
                  leadership a single place to see which agents exist, what
                  they’re allowed to touch, how often they’re overridden by a
                  human, and what they cost. No agent should be a mystery
                  script nobody remembers deploying.
                </p>
              </div>
            </div>
          </ParticleCrown>
        </Container>
      </section>
    </MarketingPageShell>
  );
}
