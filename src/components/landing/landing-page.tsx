"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, rise, stagger, useReduceMotionSafe } from "./motion-kit";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  AnalyticsMini,
  BranchDiagram,
  ChaosVsSessionDiagram,
  ContextSpineList,
  HandoffDiagram,
  RolesMatrix,
  ToolMeshDiagram,
} from "./diagrams";
import { Container } from "./container";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Minus, Plus } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { DayThousandPanel } from "./closer-panels";
import { ParticleCrown, ProceduralSquareParticles } from "./dissolve-edge";
import { GovernanceMock } from "./governance-mock";
import { HeroBackdrop, HeroDissolveEdge } from "./hero-backdrop";
import { LandingNav } from "./landing-nav";
import { LIFECYCLE_PANELS } from "./lifecycle-panels";
import { Reveal } from "./reveal";
import { SessionMock } from "./session-mock";
import {
  WorkflowAgency,
  WorkflowEngineering,
  WorkflowIncident,
  WorkflowLegal,
} from "./who-its-for-panels";
import { PillarMemory, PillarNetwork, PillarWaves } from "./pillar-isometrics";
import "./landing.css";

/** Italic EB Garamond orange — headline accent technique */
function Accent({ children }: { children: ReactNode }) {
  return <span className="hl-accent">{children}</span>;
}

/** Scroll-spy: when a list item crosses the mid viewport, update active index. */
function useListScrollSpy(
  count: number,
  onActive: (index: number) => void,
  enabled: boolean
) {
  const itemRefs = useRef<(HTMLElement | null)[]>([]);

  const setItemRef = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      itemRefs.current[index] = el;
    },
    []
  );

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const nodes = itemRefs.current.filter(Boolean) as HTMLElement[];
    if (nodes.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort(
            (a, b) =>
              Math.abs(a.boundingClientRect.top - window.innerHeight * 0.4) -
              Math.abs(b.boundingClientRect.top - window.innerHeight * 0.4)
          );
        const top = visible[0];
        if (!top) return;
        const idx = Number((top.target as HTMLElement).dataset.index);
        if (!Number.isNaN(idx)) onActive(idx);
      },
      { root: null, rootMargin: "-40% 0px -40% 0px", threshold: 0 }
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [count, enabled, onActive]);

  return { setItemRef };
}

const STEPS = [
  {
    title: "Build",
    copy: "Start from a blank session or a template (Incident Response, Architecture Decision). Connect tools. Invite the right roles.",
  },
  {
    title: "Run",
    copy: "Humans + agents work in one event log. Presence, streaming, suggestions, cost meter — all live.",
  },
  {
    title: "Govern",
    copy: "Policies raise checkpoints. Approvers resolve with context. Risky tool calls never slip through.",
  },
  {
    title: "Replay & reuse",
    copy: "Scrub the timeline. Branch. Merge. Extract a playbook so the next incident isn’t from scratch.",
  },
];

const FAQ = [
  {
    q: "Is this just shared ChatGPT?",
    a: "No. Shared chat is a feature. Multiplayer AI is a system of record — roles, enforceable checkpoints, branching, cost controls, tool permissions, memory, and full replay.",
  },
  {
    q: "Do we have to leave Claude / Cursor?",
    a: "No. Bring the models and agents you already use. We orchestrate collaboration and governance around them.",
  },
  {
    q: "What is a checkpoint?",
    a: "A hard pause. When a policy matches (keyword, tool call, budget, manual), the session stops until the right role approves, rejects, or modifies.",
  },
  {
    q: "What is branching?",
    a: "Git for AI reasoning. Fork a session at any decision, explore alternatives in parallel, compare, and merge — with an audit of what you rejected.",
  },
  {
    q: "Who is this for first?",
    a: "AI-native engineering and product teams, then legal/compliance-heavy orgs, incident/SRE groups, and consultancies who need client-visible AI work.",
  },
  {
    q: "How is memory different from “chat history”?",
    a: "Curated, scoped facts with citations — company / team / project / personal — retrieved into new sessions so you don’t re-teach the org every Monday.",
  },
];

const PLATFORM = [
  {
    title: "Roles",
    status: "RBAC",
    description:
      "Owner · Pilot · Co-Pilot · Reviewer · Observer · Auditor. Clear permissions. No “everyone can do everything” chaos.",
    visual: <RolesMatrix />,
  },
  {
    title: "Branching",
    status: "Branch active",
    description:
      "Fork any moment. Explore alternatives side by side. Merge the winner. Archive the rest with proof.",
    visual: <BranchDiagram />,
  },
  {
    title: "Async handoffs",
    status: "Handoff brief",
    description:
      "Agents pause for decisions. Handoff briefs write themselves. India picks up where the US left the checkpoint.",
    visual: <HandoffDiagram />,
  },
  {
    title: "Tool Mesh",
    status: "Connected",
    description:
      "GitHub, Linear, Notion, Slack — connected once, permissioned per agent, checkpointed when it matters.",
    visual: <ToolMeshDiagram />,
  },
  {
    title: "Context Spine",
    status: "Memory recalled",
    description:
      "Related PRs, issues, and past decisions surface automatically so nobody digs Slack for an hour.",
    visual: <ContextSpineList />,
  },
  {
    title: "Analytics",
    status: "Live",
    description:
      "Cost meters, budget locks, intervention patterns, outcome dashboards for leaders who need visibility without joining every session.",
    visual: <AnalyticsMini />,
  },
];

/**
 * Selectable list card for the sticky sections. The active plate + accent bar
 * share a `layoutId`, so selection springs between cards instead of snapping.
 */
function StepCard({
  index,
  active,
  onClick,
  title,
  body,
  layoutId,
  titleClass,
  bodyClass,
  itemRef,
}: {
  index: number;
  active: boolean;
  onClick: () => void;
  title: string;
  body: string;
  layoutId: string;
  titleClass: string;
  bodyClass: string;
  itemRef: (el: HTMLElement | null) => void;
}) {
  const reduce = useReduceMotionSafe();
  return (
    <motion.button
      type="button"
      ref={itemRef}
      data-index={index}
      onClick={onClick}
      variants={rise}
      whileHover={reduce ? undefined : { y: -2 }}
      transition={{ duration: 0.25, ease: EASE }}
      aria-pressed={active}
      className={cn(
        "relative w-full overflow-hidden rounded-xl border p-5 text-left transition-[border-color,box-shadow] duration-300 md:p-6",
        active
          ? "border-[#E8C4B5] shadow-[0_8px_30px_rgba(0,0,0,0.04)]"
          : "border-[var(--border)] bg-[var(--bg-white)] hover:border-[rgba(20,20,20,0.18)] hover:shadow-[0_6px_24px_rgba(0,0,0,0.03)]"
      )}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          aria-hidden
          className="absolute inset-0 rounded-xl bg-[#F8EDE7]"
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
        >
          <span className="absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--accent)]" />
        </motion.span>
      )}
      <span className="relative block">
        <span
          className={cn(
            "control-num tabular-nums transition-colors duration-300",
            active ? "text-[var(--accent)]" : "text-[var(--text-faint)]"
          )}
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <h3
          className={cn(
            titleClass,
            "mt-1.5 transition-colors duration-300",
            active ? "text-[var(--text)]" : "control-title-muted"
          )}
        >
          {title}
        </h3>
        <p className={cn(bodyClass, "mt-2.5")}>{body}</p>
      </span>
    </motion.button>
  );
}

/** Stagger wrapper for a list of StepCards. */
function StepList({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReduceMotionSafe();
  return (
    <motion.div
      className={className}
      variants={reduce ? stagger(0) : stagger(0.08)}
      initial="hidden"
      animate={reduce ? "show" : undefined}
      whileInView="show"
      viewport={{ once: true, amount: 0.12 }}
    >
      {children}
    </motion.div>
  );
}

/** Browser-chrome frame around the live session mock. */
function HeroProductFrame() {
  return (
    <div className="relative z-[1] overflow-hidden rounded-none border border-[var(--border-dark)] bg-[var(--surface-dark)] shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
      <div className="flex items-center gap-1.5 border-b border-[var(--border-dark)] bg-[#161616] px-4 py-2.5">
        <span className="size-2 rounded-full bg-white/25" />
        <span className="size-2 rounded-full bg-white/25" />
        <span className="size-2 rounded-full bg-white/25" />
        <span className="ml-2 text-[11px] text-[var(--text-muted-on-dark)]">
          multiplayer.ai / sessions
        </span>
      </div>
      <div className="p-3 sm:p-5 md:p-6">
        <SessionMock className="rounded-none border-0 shadow-none" />
      </div>
    </div>
  );
}

export function LandingPage() {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [platformIdx, setPlatformIdx] = useState(0);
  const ActivePanel = LIFECYCLE_PANELS[step];
  const ActivePlatform = PLATFORM[platformIdx];

  const onStepSpy = useCallback((i: number) => {
    setPaused(true);
    setStep(i);
  }, []);
  const onPlatformSpy = useCallback((i: number) => {
    setPlatformIdx(i);
  }, []);

  const { setItemRef: setStepRef } = useListScrollSpy(
    STEPS.length,
    onStepSpy,
    true
  );
  const { setItemRef: setPlatformRef } = useListScrollSpy(
    PLATFORM.length,
    onPlatformSpy,
    true
  );

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setStep((s) => (s + 1) % STEPS.length), 5000);
    return () => clearInterval(id);
  }, [paused]);

  function selectStep(i: number) {
    setPaused(true);
    setStep(i);
  }

  function selectPlatform(i: number) {
    setPlatformIdx(i);
  }

  return (
    <div className="landing min-h-screen">
      <LandingNav />

      {/* HERO — dark panel; bottom edge dissolves into the cream page */}
      <section
        data-hero-dark
        className="hero-dark relative overflow-hidden bg-[#0d0d0d] pt-24"
      >
        <HeroBackdrop />

        <Container className="relative z-10 flex flex-col items-center pb-24 pt-14 text-center sm:pt-20">
          <div className="relative w-full max-w-3xl">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative"
            >
              <span className="landing-eyebrow">
                Collaborative AI infrastructure
              </span>
            </motion.div>

            <h1 className="hl-display relative mx-auto">
              <motion.span
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 }}
              >
                AI work, finally{" "}
              </motion.span>
              <motion.span
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.18 }}
              >
                <Accent>multiplayer</Accent>
              </motion.span>
              .
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.32 }}
              className="hero-sub relative mx-auto"
            >
              Shared sessions where teams and agents co-pilot live, pause for
              human approval, branch parallel reasoning, and keep institutional
              memory — so serious work stops living in private chats.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.42 }}
              className="relative mt-7 flex flex-wrap items-center justify-center gap-2.5"
            >
              <Link
                href="/sign-up"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "h-10 bg-[var(--accent)] px-5 text-[0.9375rem] text-white hover:bg-[var(--accent-hover)]"
                )}
              >
                Get started
              </Link>
              <Dialog>
                <DialogTrigger
                  className={cn(
                    buttonVariants({ size: "lg", variant: "ghost" }),
                    "h-10 px-4 text-[0.9375rem] text-[var(--text-muted-on-dark)] hover:bg-white/5 hover:text-[var(--text-on-dark)]"
                  )}
                >
                  Watch demo
                </DialogTrigger>
                <DialogContent className="border-[var(--border)] bg-[var(--bg-white)] text-[var(--text)] sm:max-w-lg">
                  <DialogHeader>
                    <DialogTitle>Product demo</DialogTitle>
                    <DialogDescription className="text-[var(--text-muted)]">
                      A short walkthrough of live multiplayer sessions,
                      checkpoints, and branching — coming soon. Book a
                      walkthrough meanwhile.
                    </DialogDescription>
                  </DialogHeader>
                  <Link
                    href="/sign-up"
                    className={cn(
                      buttonVariants(),
                      "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                    )}
                  >
                    Book a walkthrough
                  </Link>
                </DialogContent>
              </Dialog>
            </motion.div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="hero-models relative mt-4 text-[13px] font-normal"
            >
              Claude · GPT · Gemini · Cursor
            </motion.p>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.48, duration: 0.55 }}
            className="relative mt-14 w-full max-w-6xl sm:mt-20"
          >
            <HeroProductFrame />
          </motion.div>
        </Container>
      </section>
      <HeroDissolveEdge />

      {/* PROBLEM */}
      <section className="landing-section">
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <Reveal>
              <h2 className="hl-section">
                Today’s AI is <Accent>single-player</Accent> in a multiplayer
                world.
              </h2>
              <p className="control-intro mt-6 !max-w-none">
                You open Claude or ChatGPT alone. You prompt. You copy the answer
                into Slack or a Doc. If a teammate needs to redirect the agent,
                they start over. If legal must approve before the agent continues,
                you screenshot the chat and email it. Long-running agents leave
                you with an opaque transcript and no system of record.
              </p>
              <p className="mt-6 text-lg text-[var(--text)] sm:text-xl">
                That is the 2012 Photoshop moment for AI — and the collaboration
                layer is still missing.
              </p>
            </Reveal>
            <ChaosVsSessionDiagram />
          </div>
        </Container>
      </section>

      {/* PILLARS — wireframe tops + dissolve flush to card edge */}
      <section id="product" className="landing-section bg-[var(--bg-soft)]">
        <Container>
          <Reveal className="text-center">
            <h2 className="hl-section">
              One workspace for every serious{" "}
              <Accent>AI interaction</Accent>.
            </h2>
            <p className="control-intro mx-auto mt-5 max-w-xl text-center">
              Collaborate live. Govern every high-stakes step. Remember what the
              company already decided.
            </p>
          </Reveal>
          <div className="mt-16 grid gap-6 md:grid-cols-3">
            {[
              {
                visual: <PillarNetwork />,
                kicker: "Co-pilot together",
                key: "live-multiplayer",
                title: (
                  <>
                    Live <Accent>multiplayer</Accent> sessions
                  </>
                ),
                copy: "Invite pilots, reviewers, and observers into the same AI session. See reasoning stream in real time. Take control, suggest a redirect, or watch without interfering.",
              },
              {
                visual: <PillarWaves />,
                kicker: "Govern the agent",
                key: "checkpoints-enforce",
                title: (
                  <>
                    Checkpoints that actually <Accent>enforce</Accent>
                  </>
                ),
                copy: "Pause before production actions, spend thresholds, PII access, or custom policies. The right role approves — with an immutable audit trail.",
              },
              {
                visual: <PillarMemory />,
                kicker: "Never restart from zero",
                key: "memory-compounds",
                title: (
                  <>
                    Team memory that <Accent>compounds</Accent>
                  </>
                ),
                copy: "Decisions, constraints, and playbooks persist across sessions. New work inherits curated company context with citations back to the source.",
              },
            ].map((p, i) => (
              <Reveal key={p.key} delay={i * 0.1} className="h-full">
                <div className="relative flex h-full flex-col overflow-visible pt-24">
                  <article className="relative z-10 flex h-full min-h-0 flex-1 flex-col overflow-visible rounded-none border border-t-0 border-[var(--border)] bg-[var(--bg-white)] shadow-[0_12px_40px_rgba(20,20,20,0.05)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_50px_rgba(20,20,20,0.08)]">
                    <div className="relative w-full overflow-visible">
                      <ProceduralSquareParticles height={88} tuck={2} />
                      <div className="relative z-10 h-48 w-full overflow-hidden rounded-none bg-[#0a0a0a] sm:h-52">
                        {p.visual}
                      </div>
                    </div>
                    <div className="relative z-10 flex flex-1 flex-col rounded-none bg-[var(--bg-white)] p-6">
                      <p className="card-overline">{p.kicker}</p>
                      <h3 className="card-title mt-2">{p.title}</h3>
                      <p className="card-body mt-6 flex-1">{p.copy}</p>
                    </div>
                  </article>
                </div>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      {/* SESSION LIFECYCLE — left scrolls, right sticky until section ends */}
      <section
        id="work-session"
        className="landing-section relative overflow-visible"
      >
        <Container className="overflow-visible">
          <header className="max-w-[48rem]">
            <h2 className="hl-section">
              The AI work session — your new system of{" "}
              <Accent>record</Accent>.
            </h2>
            <p className="control-intro mt-4 max-w-[42rem]">
              One continuous loop from setup to playbook — click a step to see
              how each stage looks inside the session.
            </p>
          </header>

          <div className="mt-12 grid grid-cols-1 gap-10 overflow-visible lg:grid-cols-2 lg:gap-14">
            {/* LEFT — tall scrolling list (defines row height) */}
            <StepList className="flex flex-col gap-4 pb-32 md:gap-5">
              {STEPS.map((s, i) => (
                <StepCard
                  key={s.title}
                  index={i}
                  active={step === i}
                  onClick={() => selectStep(i)}
                  title={s.title}
                  body={s.copy}
                  layoutId="active-step"
                  titleClass="step-title"
                  bodyClass="step-body"
                  itemRef={setStepRef(i)}
                />
              ))}
            </StepList>

            {/* RIGHT column stretches to left height; sticky child pins inside */}
            <div className="relative hidden lg:block">
              <div className="sticky top-28">
                <div className="relative w-full">
                  <ParticleCrown height={88} tuck={2}>
                    <div className="overflow-hidden rounded-none border border-[var(--border-dark)] bg-[var(--surface-dark)] p-6 shadow-[0_30px_80px_rgba(0,0,0,0.22)] sm:p-7">
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={step}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.25, ease: EASE }}
                        >
                          <ActivePanel />
                          <p className="mt-5 border-t border-[var(--border-dark)] pt-4 text-sm font-normal leading-relaxed text-[var(--text-muted-on-dark)]">
                            {STEPS[step].copy}
                          </p>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </ParticleCrown>
                </div>
              </div>
            </div>

            {/* Mobile: panel under list, no sticky */}
            <div className="lg:hidden">
              <ParticleCrown height={72} tuck={2}>
                <div className="overflow-hidden rounded-none border border-[var(--border-dark)] bg-[var(--surface-dark)] p-5 shadow-[0_30px_80px_rgba(0,0,0,0.22)]">
                  <ActivePanel />
                  <p className="mt-4 border-t border-[var(--border-dark)] pt-3 text-sm text-[var(--text-muted-on-dark)]">
                    {STEPS[step].copy}
                  </p>
                </div>
              </ParticleCrown>
            </div>
          </div>
        </Container>
      </section>

      {/* PLATFORM — same sticky pattern */}
      <section
        id="platform"
        className="landing-section relative overflow-visible bg-[var(--bg-soft)]"
      >
        <Container className="overflow-visible">
          <header className="max-w-[48rem]">
            <h2 className="hl-section">
              The low-code control plane for{" "}
              <Accent>collaborative AI</Accent>.
            </h2>
            <p className="control-intro mt-4">
              Everything your team needs to run AI as organizational
              infrastructure — not a private habit. Click a capability to see it
              alone.
            </p>
          </header>

          <div className="mt-12 grid grid-cols-1 gap-10 overflow-visible lg:grid-cols-2 lg:gap-14">
            <StepList className="flex flex-col gap-4 pb-32 md:gap-5">
              {PLATFORM.map((p, i) => (
                <StepCard
                  key={p.title}
                  index={i}
                  active={platformIdx === i}
                  onClick={() => selectPlatform(i)}
                  title={p.title}
                  body={p.description}
                  layoutId="active-platform"
                  titleClass="control-title"
                  bodyClass="control-body"
                  itemRef={setPlatformRef(i)}
                />
              ))}
            </StepList>

            <div className="relative hidden lg:block">
              <div className="sticky top-28">
                <div className="relative w-full">
                  <ParticleCrown height={88} tuck={2}>
                    <div className="relative overflow-hidden rounded-none border border-[var(--border-dark)] bg-[var(--surface-dark)] p-6 shadow-[0_30px_80px_rgba(0,0,0,0.22)] sm:p-7">
                      <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_110%,rgba(232,93,51,0.10),transparent_70%)]"
                      />
                      <div className="relative mb-4 flex items-center justify-between border-b border-[var(--border-dark)] pb-3">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted-on-dark)]">
                          {ActivePlatform.title}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="rounded-none border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--accent)]">
                            {ActivePlatform.status}
                          </span>
                          <span className="size-1.5 bg-[var(--accent)]" />
                        </div>
                      </div>
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={ActivePlatform.title}
                          className="relative"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.25, ease: EASE }}
                        >
                          {ActivePlatform.visual}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </ParticleCrown>
                </div>
              </div>
            </div>

            <div className="lg:hidden">
              <ParticleCrown height={72} tuck={2}>
                <div className="overflow-hidden rounded-none border border-[var(--border-dark)] bg-[var(--surface-dark)] p-5">
                  <p className="mb-3 font-mono text-[10px] uppercase tracking-wide text-[var(--text-muted-on-dark)]">
                    {ActivePlatform.title}
                  </p>
                  {ActivePlatform.visual}
                </div>
              </ParticleCrown>
            </div>
          </div>
        </Container>
      </section>

      {/* INTEGRATIONS — compact strip (replaces full “Meet teams…” section) */}
      <section className="border-y border-[var(--border)] bg-[var(--bg)] py-8 md:py-10">
        <Container>
          <p className="text-center text-sm text-[var(--text-muted)] sm:text-[0.95rem]">
            Works with the tools you already use —{" "}
            <span className="font-medium text-[var(--text)]">
              Claude · GPT · Gemini · Cursor · Slack · GitHub · Linear · Notion
            </span>
          </p>
        </Container>
      </section>

      {/* A — GOVERNANCE (single source of truth) */}
      <section id="governance" className="landing-section">
        <Container>
          <div className="grid items-start gap-12 lg:grid-cols-2 lg:gap-16">
            <Reveal>
              <p className="hl-eyebrow">Governance</p>
              <h2 className="hl-section mt-5">
                Enterprise-grade control, without slowing the{" "}
                <Accent>team</Accent> down.
              </h2>
              <p className="control-intro mt-4">
                Enforce who can pilot, when the agent must wait, and what gets
                recorded — so serious AI work stays fast and auditable.
              </p>
              <ul className="mt-10 space-y-8">
                {[
                  {
                    title: "Roles & policies",
                    copy: "Who pilots, who approves, what triggers a pause.",
                  },
                  {
                    title: "Immutable event log",
                    copy: "Every message, tool call, approval, branch — replayable.",
                  },
                  {
                    title: "Data boundaries",
                    copy: "Org-scoped memory, guest sandboxes, no cross-tenant leakage.",
                  },
                ].map((item) => (
                  <li
                    key={item.title}
                    className="border-l-2 border-[var(--accent)] pl-4"
                  >
                    <h3 className="gov-title">{item.title}</h3>
                    <p className="gov-body mt-2">{item.copy}</p>
                  </li>
                ))}
              </ul>
              <p className="compliance-whisper mt-10">
                SOC 2 roadmap · GDPR-ready posture · SSO / SCIM (enterprise)
              </p>
            </Reveal>

            <Reveal delay={0.08}>
              <ParticleCrown height={88} tuck={2}>
                <GovernanceMock />
              </ParticleCrown>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* B — WHO IT’S FOR */}
      <section id="who-its-for" className="landing-section bg-[var(--bg-soft)]">
        <Container>
          <Reveal>
            <header className="max-w-[48rem]">
              <h2 className="hl-section">
                Built for the <Accent>moments</Accent> where a private chat isn’t
                enough.
              </h2>
              <p className="control-intro mt-4">
                Same product, different pressure — architecture calls, incidents,
                compliance, and client-visible AI work.
              </p>
            </header>
          </Reveal>

          <div className="mt-14 grid gap-5 sm:grid-cols-2">
            {[
              {
                visual: <WorkflowEngineering />,
                title: "Architecture decisions with a URL",
                copy: "Branch approaches, merge the winner, keep the rejected path in the audit trail.",
              },
              {
                visual: <WorkflowIncident />,
                title: "War rooms that leave a playbook",
                copy: "Pause risky tool calls, hand off across timezones, extract what worked for next time.",
              },
              {
                visual: <WorkflowLegal />,
                title: "Review without interfering",
                copy: "Auditors watch live or replay later — every approval is already on the record.",
              },
              {
                visual: <WorkflowAgency />,
                title: "Invite the client into the session",
                copy: "External partners join with sandbox permissions — collaboration without oversharing.",
              },
            ].map((panel, i) => (
              <Reveal key={panel.title} delay={i * 0.05}>
                <article className="flex h-full flex-col overflow-hidden rounded-none border border-[var(--border)] bg-[var(--bg-white)]">
                  <div className="p-3 sm:p-4">{panel.visual}</div>
                  <div className="flex flex-1 flex-col border-t border-[var(--border)] px-5 pb-6 pt-4">
                    <h3 className="card-title">{panel.title}</h3>
                    <p className="card-body mt-2 !max-w-none">{panel.copy}</p>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-14">
            <blockquote className="moments-quote mx-auto max-w-[40rem]">
              <p>
                “We stopped pasting Claude into Slack. Architecture decisions now
                have a URL, an owner, and a replay.”
              </p>
              <footer className="moments-quote-attr">— Engineering Lead</footer>
            </blockquote>
          </Reveal>
        </Container>
      </section>

      {/* PHILOSOPHY — text-only research statement */}
      <section className="landing-section">
        <Container>
          <div className="grid items-start gap-10 lg:grid-cols-[1.6fr_1fr] lg:gap-16">
            <Reveal>
              <p className="hl-eyebrow">Research</p>
              <h2 className="hl-section-lg mt-5">
                We study what makes AI work <Accent>hold</Accent> — how teams
                should share control, when an agent must wait, and how a company
                should remember what it already learned.
              </h2>
            </Reveal>
            <Reveal delay={0.08} className="lg:pt-11">
              <p className="control-intro !max-w-none">
                Multiplayer AI is not another chat UI. It is the collaboration
                primitive: session + roles + checkpoints + branches + memory +
                replay. Everything we ship rests on that structure rather than on
                prompt tricks — so approvals are enforceable, branches are
                auditable, and institutional knowledge can be recalled with
                citations instead of tribal memory. The product behaves like a
                system of record for AI work: durable enough for five years of
                decisions, still light enough for a Tuesday afternoon incident.
              </p>
              <a
                href="#product"
                className="mt-8 inline-block text-base font-semibold text-[var(--text)] underline underline-offset-4 hover:text-[var(--accent)]"
              >
                Take me to the product →
              </a>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* FAQ — editorial accordion */}
      <section className="landing-section bg-[var(--bg-soft)]">
        <Container>
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
            {/* No motion transform here — sticky needs a clean ancestor */}
            <div className="sticky-panel max-w-[42rem]">
              <p className="hl-eyebrow">Questions</p>
              <h2 className="hl-section mt-3">
                Collaborative AI, in <Accent>plain terms</Accent>.
              </h2>
              <p className="control-intro mt-4">
                Six things people ask before their first shared session.
              </p>
            </div>
            <div>
              <Accordion
                multiple={false}
                defaultValue={[FAQ[0].q]}
                className="faq-accordion"
              >
                {FAQ.map((item) => (
                  <AccordionItem
                    key={item.q}
                    value={item.q}
                    className="border-b border-[var(--border)]"
                  >
                    <AccordionTrigger className="faq-trigger rounded-none border-0 py-5 pr-1 text-left hover:no-underline focus-visible:ring-0 md:py-6 **:data-[slot=accordion-trigger-icon]:hidden!">
                      <span className="pr-6">{item.q}</span>
                      <span
                        aria-hidden
                        className="mt-1 flex size-6 shrink-0 items-center justify-center border border-[var(--border)] text-[var(--text-muted)] transition group-aria-expanded/accordion-trigger:border-[var(--accent)] group-aria-expanded/accordion-trigger:text-[var(--accent)]"
                      >
                        <Plus className="size-3.5 group-aria-expanded/accordion-trigger:hidden" />
                        <Minus className="hidden size-3.5 group-aria-expanded/accordion-trigger:block" />
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="faq-answer pb-6">
                      {item.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </div>
        </Container>
      </section>

      {/* CLOSER — single closing statement before footer */}
      <section
        id="pricing"
        className="relative overflow-hidden pt-[clamp(6rem,11vw,9.5rem)] pb-[clamp(4rem,7vw,6rem)]"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_30%,rgba(232,93,51,0.10),transparent_70%),radial-gradient(ellipse_90%_60%_at_50%_100%,rgba(20,20,20,0.05),transparent_70%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.16] mix-blend-multiply"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.35 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
          }}
        />
        <Container className="relative">
          <Reveal className="mx-auto flex max-w-[52rem] flex-col items-center text-center">
            <p className="hl-eyebrow">Day one thousand</p>
            <h2 className="hl-section mt-6">
              If your team ships with AI for five years, what should be different
              on <Accent>day one thousand</Accent>?
            </h2>
            <p className="control-intro mx-auto mt-7 max-w-[40rem] text-center">
              A complete history of decisions. Playbooks extracted from real
              incidents. Agents that inherit constraints. Humans who still hold
              the keys.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link
                href="/sign-up"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "h-11 rounded-none bg-[var(--accent)] px-7 font-semibold text-white hover:bg-[var(--accent-hover)]"
                )}
              >
                Get started
              </Link>
              <Link
                href="/sign-up"
                className={cn(
                  buttonVariants({ size: "lg", variant: "outline" }),
                  "h-11 rounded-none border-[var(--text)]/20 bg-transparent px-6 font-medium text-[color:var(--text)] hover:bg-black/5 hover:text-[color:var(--text)] dark:border-[var(--text)]/20 dark:bg-transparent dark:hover:bg-black/5"
                )}
              >
                Book a walkthrough
              </Link>
            </div>
            <ul className="mt-8 flex flex-wrap justify-center gap-2.5">
              {["Decision history", "Playbooks", "Human approvals"].map((c) => (
                <li
                  key={c}
                  className="inline-flex items-center gap-2 rounded-none border border-[var(--border)] bg-[var(--bg-white)]/80 px-3 py-1.5 text-[0.8rem] font-medium text-[var(--text-muted)]"
                >
                  <span className="size-1.5 bg-[var(--accent)]" />
                  {c}
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={0.1} className="mx-auto mt-16 max-w-5xl">
            <ParticleCrown height={72} tuck={2}>
              <DayThousandPanel />
            </ParticleCrown>
          </Reveal>
        </Container>
      </section>

      {/* FOOTER */}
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
              {[
                {
                  title: "Product",
                  links: [
                    "Sessions",
                    "Checkpoints",
                    "Branching",
                    "Memory",
                    "Playbooks",
                    "Analytics",
                  ],
                },
                {
                  title: "Platform",
                  links: ["Tool Mesh", "Models", "Roles", "API", "Status"],
                },
                {
                  title: "Resources",
                  links: ["Docs", "Demo", "Blog", "Changelog", "Security"],
                },
                {
                  title: "Company",
                  links: ["About", "Careers", "Contact", "Legal"],
                },
              ].map((col) => (
                <div key={col.title} className="min-w-0">
                  <h3 className="footer-heading">{col.title}</h3>
                  <ul className="mt-4 space-y-2.5">
                    {col.links.map((l) => (
                      <li key={l}>
                        <a href="#" className="footer-link">
                          {l}
                        </a>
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
            <nav className="flex flex-wrap gap-x-5 gap-y-2">
              {["Twitter/X", "LinkedIn", "Privacy", "Terms"].map((l) => (
                <a key={l} href="#" className="footer-legal hover:text-[var(--text)]">
                  {l}
                </a>
              ))}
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
    </div>
  );
}
