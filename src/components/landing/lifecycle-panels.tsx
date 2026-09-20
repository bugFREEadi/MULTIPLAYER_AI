"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAmbientEnabled, useStageLoop } from "./ambient-loop";
import { Breathe, Caret, Diagram, EASE, LiveDot, rise, settle, stagger, useDiagramLive } from "./motion-kit";

/* ------------------------------------------------------------------ */
/* Shared chrome                                                       */
/* ------------------------------------------------------------------ */

function PanelChrome({
  title,
  status,
  children,
}: {
  title: string;
  status?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-[320px]">
      {/* subtle orange glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_110%,rgba(232,93,51,0.10),transparent_70%)]"
      />
      <div className="relative">
        <div className="mb-5 flex items-center justify-between border-b border-[var(--border-dark)] pb-3">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--text-muted-on-dark)]">
            {title}
          </span>
          <div className="flex items-center gap-2">
            {status}
            <span className="size-1.5 bg-[var(--accent)]" />
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[color:var(--text-muted-on-dark)]">
      {children}
    </p>
  );
}

function DarkBadge({
  children,
  accent = false,
  className = "",
}: {
  children: ReactNode;
  accent?: boolean;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={`h-auto rounded-none px-2 py-0.5 text-[10px] font-medium ${
        accent
          ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[color:var(--accent)]"
          : "border-[var(--border-dark)] bg-white/5 text-[color:var(--text-on-dark)]"
      } ${className}`}
    >
      {children}
    </Badge>
  );
}

function Avatar({ label, tone }: { label: string; tone: string }) {
  return (
    <span
      className="flex size-6 items-center justify-center border-2 border-[var(--surface-dark)] text-[9px] font-bold"
      style={{ background: tone, color: tone === "#E85D33" ? "#fff" : "#141414" }}
    >
      {label}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* 1 — Build / Session setup                                           */
/* ------------------------------------------------------------------ */

type BuildStage = 0 | 1 | 2 | 3;
function BuildScene() {
  const live = useDiagramLive();
  // 0: incident template · slack pending → 1: slack connects → 2: switch template → 3: hold
  const stage = useStageLoop<BuildStage>(
    [
      { stage: 0, ms: 2600 },
      { stage: 1, ms: 2200 },
      { stage: 2, ms: 2600 },
      { stage: 3, ms: 2200 },
    ],
    live,
    0
  );
  const activeTemplate = stage >= 2 ? 1 : 0;
  const slackOn = stage === 1 || stage === 2;
  return (
    <PanelChrome title="Session setup" status={<DarkBadge>Draft</DarkBadge>}>
      <motion.div variants={stagger(0.07)}>
        <motion.div variants={rise}>
          <Label>Template</Label>
        </motion.div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {[
            { name: "Incident Response", meta: "SEV playbook · 4 roles · checkpoints on" },
            { name: "Architecture Decision", meta: "Branch compare · ADR export" },
          ].map((t, i) => {
            const on = activeTemplate === i;
            return (
              <motion.button
                key={t.name}
                type="button"
                variants={rise}
                className={`relative rounded-none border px-3 py-3 text-left transition-colors duration-500 ${
                  on
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-dark)] bg-white/[0.03]"
                }`}
              >
                <p
                  className={`text-sm font-semibold transition-colors duration-500 ${
                    on ? "text-[color:var(--accent)]" : "text-[color:var(--text-on-dark)]"
                  }`}
                >
                  {t.name}
                </p>
                <p className="mt-1 text-[11px] text-[color:var(--text-muted-on-dark)]">{t.meta}</p>
                {on && (
                  <motion.span
                    aria-hidden
                    className="absolute right-2.5 top-2.5 size-1.5 bg-[var(--accent)]"
                    animate={live ? { opacity: [1, 0.35, 1] } : { opacity: 1 }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                  />
                )}
              </motion.button>
            );
          })}
        </div>

        <div className="mt-5">
          <motion.div variants={rise}>
            <Label>Invite roles</Label>
          </motion.div>
          <motion.div variants={stagger(0.08)} className="mt-2 flex flex-wrap items-center gap-2">
            {[
              { role: "Pilot", who: "Ada", tone: "#E85D33" },
              { role: "Reviewer", who: "Priya", tone: "#F5F3EE" },
              { role: "Observer", who: "Sam", tone: "#A8A59E" },
            ].map((r) => (
              <motion.span
                key={r.role}
                variants={settle}
                className="flex items-center gap-2 rounded-none border border-[var(--border-dark)] bg-white/5 py-1 pl-1 pr-2.5"
              >
                <Avatar label={r.who[0]} tone={r.tone} />
                <span className="text-[11px] text-[color:var(--text-on-dark)]">{r.who}</span>
                <span className="font-mono text-[9px] uppercase text-[color:var(--text-muted-on-dark)]">
                  {r.role}
                </span>
              </motion.span>
            ))}
            <motion.span variants={settle}>
              <Breathe min={0.5} duration={2.8}>
                <DarkBadge>+ Add</DarkBadge>
              </Breathe>
            </motion.span>
          </motion.div>
        </div>

        <div className="mt-5">
          <motion.div variants={rise}>
            <Label>Connected tools</Label>
          </motion.div>
          <motion.div variants={stagger(0.08)} className="mt-2 grid grid-cols-3 gap-2">
            {[
              { name: "GitHub", scope: "read · write PR", on: true },
              { name: "Linear", scope: "read", on: true },
              { name: "Slack", scope: slackOn ? "read · post" : "pending auth", on: slackOn, pending: true },
            ].map((t) => (
              <motion.div
                key={t.name}
                variants={rise}
                className={`rounded-none border px-2.5 py-2 transition-colors duration-500 ${
                  t.on ? "border-[var(--border-dark)] bg-white/[0.03]" : "border-dashed border-[var(--border-dark)] bg-transparent"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {t.on ? (
                    <LiveDot className="size-1.5" square />
                  ) : (
                    <motion.span
                      className="size-1.5 bg-white/30"
                      animate={live ? { opacity: [0.3, 1, 0.3] } : { opacity: 0.6 }}
                      transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
                    />
                  )}
                  <p className="text-[11px] font-semibold text-[color:var(--text-on-dark)]">{t.name}</p>
                </div>
                <p className="mt-1 font-mono text-[9px] text-[color:var(--text-muted-on-dark)]">{t.scope}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </motion.div>
    </PanelChrome>
  );
}

export function PanelBuild() {
  return (
    <Diagram hover={false} lift={0} amount={0.2}>
      <BuildScene />
    </Diagram>
  );
}

/* ------------------------------------------------------------------ */
/* 2 — Run / Live session                                              */
/* ------------------------------------------------------------------ */

const RUN_TOKENS = [
  "Postgres wins on audit joins",
  "Postgres wins on audit joins; Dynamo on write fan-out",
  "Postgres wins on audit joins; Dynamo on write fan-out — recommend Postgres",
];

function RunScene() {
  const live = useDiagramLive();
  const tok = useStageLoop<0 | 1 | 2>(
    [
      { stage: 0, ms: 2400 },
      { stage: 1, ms: 2400 },
      { stage: 2, ms: 3200 },
    ],
    live,
    2
  );
  const spend = (12.4 + tok * 0.11).toFixed(2);
  const pct = 24.8 + tok * 1.4;
  return (
    <PanelChrome
      title="Live session"
      status={
        <DarkBadge accent className="inline-flex items-center gap-1.5">
          <LiveDot className="size-1.5" square />
          Live
        </DarkBadge>
      }
    >
      <motion.div variants={stagger(0.07)}>
        <motion.div variants={rise} className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex -space-x-1.5">
              {[
                { l: "A", t: "#E85D33" },
                { l: "P", t: "#F5F3EE" },
                { l: "S", t: "#A8A59E" },
              ].map((a, i) => (
                <motion.span
                  key={a.l}
                  className="inline-flex"
                  animate={live ? { y: [0, -1.5, 0] } : { y: 0 }}
                  transition={{ duration: 2.6, delay: i * 0.4, repeat: Infinity, ease: "easeInOut" }}
                >
                  <Avatar label={a.l} tone={a.t} />
                </motion.span>
              ))}
            </div>
            <span className="text-[11px] text-[color:var(--text-muted-on-dark)]">3 online · Ada piloting</span>
          </div>
          <div className="w-32">
            <div className="flex justify-between font-mono text-[9px] text-[color:var(--text-muted-on-dark)]">
              <span>cost</span>
              <span className="tabular-nums text-[color:var(--accent)]">${spend} / $50</span>
            </div>
            <div className="mt-1 h-1 bg-white/10">
              <motion.div
                className="h-full bg-[var(--accent)]"
                initial={false}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.8, ease: "easeOut" }}
              />
            </div>
          </div>
        </motion.div>

        <div className="mt-4 space-y-1.5">
          {[
            { t: "14:01:02", who: "Pilot · Ada", text: "Compare Postgres vs Dynamo for the event store." },
            { t: "14:01:09", who: "tool · github.read", text: "PR #412 · schema/events.sql", mono: true },
          ].map((e) => (
            <motion.div
              key={e.t}
              variants={rise}
              className="grid grid-cols-[auto_1fr] gap-x-3 rounded-none border border-[var(--border-dark)] bg-white/[0.03] px-3 py-2"
            >
              <span className="font-mono text-[9px] text-[color:var(--text-muted-on-dark)]">{e.t}</span>
              <div>
                <p className="text-[10px] text-[color:var(--text-muted-on-dark)]">{e.who}</p>
                <p className={`mt-0.5 text-[13px] text-[color:var(--text-on-dark)] ${e.mono ? "font-mono text-[11px]" : ""}`}>
                  {e.text}
                </p>
              </div>
            </motion.div>
          ))}
          <motion.div
            variants={rise}
            className="grid grid-cols-[auto_1fr] gap-x-3 rounded-none border border-[var(--border-dark)] bg-white/[0.03] px-3 py-2"
          >
            <span className="font-mono text-[9px] text-[color:var(--text-muted-on-dark)]">14:01:18</span>
            <div>
              <p className="text-[10px] text-[color:var(--text-muted-on-dark)]">Agent · streaming</p>
              <p className="mt-0.5 min-h-[2.5rem] text-[13px] leading-5 text-[color:var(--text-on-dark)]">
                {RUN_TOKENS[tok]}
                {tok < 2 ? "…" : "."}
                <Caret />
              </p>
            </div>
          </motion.div>
        </div>

        <motion.div
          variants={rise}
          className="mt-3 flex items-center justify-between gap-3 rounded-none border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-2.5"
        >
          <div>
            <p className="font-mono text-[9px] uppercase tracking-wide text-[color:var(--accent)]">
              Suggestion · Reviewer Priya
            </p>
            <p className="mt-0.5 text-[12px] text-[color:var(--text-on-dark)]">Prefer managed ops — weigh on-call cost.</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <motion.span
              className="inline-flex"
              animate={live ? { boxShadow: ["0 0 0 0 rgba(232,93,51,0)", "0 0 0 5px rgba(232,93,51,0.22)", "0 0 0 0 rgba(232,93,51,0)"] } : undefined}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeOut" }}
            >
              <Button type="button" size="xs" className="h-6 rounded-none bg-[var(--accent)] px-2 text-[10px] text-white hover:bg-[var(--accent-hover)]">
                Accept
              </Button>
            </motion.span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="h-6 rounded-none border-[var(--border-dark)] bg-transparent px-2 text-[10px] text-[color:var(--text-on-dark)] hover:bg-white/5 hover:text-[color:var(--text-on-dark)]"
            >
              Dismiss
            </Button>
          </div>
        </motion.div>
      </motion.div>
    </PanelChrome>
  );
}

export function PanelRun() {
  return (
    <Diagram hover={false} lift={0} amount={0.2}>
      <RunScene />
    </Diagram>
  );
}

/* ------------------------------------------------------------------ */
/* 3 — Govern / Checkpoint                                             */
/* ------------------------------------------------------------------ */

function GovernScene() {
  const live = useDiagramLive();
  const dots = useStageLoop<0 | 1 | 2 | 3>(
    [0, 1, 2, 3].map((i) => ({ stage: i as 0 | 1 | 2 | 3, ms: 500 })),
    live,
    3
  );
  return (
    <PanelChrome
      title="Checkpoint"
      status={
        <Breathe min={0.55} duration={2.4}>
          <DarkBadge accent>Paused</DarkBadge>
        </Breathe>
      }
    >
      <motion.div variants={stagger(0.08)}>
        <motion.div
          variants={{
            hidden: { opacity: 0, x: 24 },
            show: { opacity: 1, x: 0, transition: { duration: 0.5, ease: EASE } },
          }}
          className="relative rounded-none border border-[var(--accent)]/45 bg-[var(--accent-soft)] p-4"
        >
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-0 border border-[var(--accent)]"
            animate={live ? { opacity: [0, 0.6, 0] } : { opacity: 0 }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          />
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--accent)]">
              Agent paused
            </p>
            <div className="flex gap-1.5">
              <DarkBadge>Approver</DarkBadge>
              <DarkBadge>Auditor on</DarkBadge>
            </div>
          </div>
          <p className="mt-3 text-sm text-[color:var(--text-on-dark)]">
            Policy match: <span className="font-semibold text-[color:var(--accent)]">production deploy</span>
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[color:var(--text-muted-on-dark)]">
            Agent requested write access to{" "}
            <span className="font-mono text-[11px] text-[color:var(--text-on-dark)]">prod.deploy_pipeline</span>. Session
            is held until an approver decides.
          </p>
        </motion.div>

        <motion.div variants={rise} className="mt-4 flex flex-wrap items-center gap-2">
          <motion.span
            className="inline-flex"
            animate={live ? { boxShadow: ["0 0 0 0 rgba(232,93,51,0)", "0 0 0 6px rgba(232,93,51,0.22)", "0 0 0 0 rgba(232,93,51,0)"] } : undefined}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeOut" }}
          >
            <Button type="button" size="sm" className="h-8 rounded-none bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]">
              Approve
            </Button>
          </motion.span>
          {["Reject", "Modify"].map((a) => (
            <Button
              key={a}
              type="button"
              size="sm"
              variant="outline"
              className="h-8 rounded-none border-[var(--border-dark)] bg-transparent px-3 text-xs text-[color:var(--text-on-dark)] hover:bg-white/5 hover:text-[color:var(--text-on-dark)]"
            >
              {a}
            </Button>
          ))}
          <span className="ml-auto font-mono text-[10px] text-[color:var(--text-muted-on-dark)]">
            waiting on Priya (VP Eng)
            <span className="inline-block w-4 text-left">{".".repeat(dots)}</span>
          </span>
        </motion.div>

        <motion.div variants={stagger(0.08)} className="mt-5 grid grid-cols-3 gap-2">
          {[
            { label: "Interventions", v: "3" },
            { label: "Spend", v: "$12.40" },
            { label: "Policy hits", v: "1", hot: true },
          ].map((s) => (
            <motion.div
              key={s.label}
              variants={rise}
              className="rounded-none border border-[var(--border-dark)] bg-white/[0.03] px-3 py-2.5"
            >
              <p className="font-mono text-[9px] uppercase tracking-wide text-[color:var(--text-muted-on-dark)]">{s.label}</p>
              <p className={`mt-1 text-base font-semibold tabular-nums ${s.hot ? "text-[color:var(--accent)]" : "text-[color:var(--text-on-dark)]"}`}>
                {s.hot ? (
                  <Breathe min={0.55} duration={2.4}>
                    {s.v}
                  </Breathe>
                ) : (
                  s.v
                )}
              </p>
            </motion.div>
          ))}
        </motion.div>
      </motion.div>
    </PanelChrome>
  );
}

export function PanelGovern() {
  return (
    <Diagram hover={false} lift={0} amount={0.2}>
      <GovernScene />
    </Diagram>
  );
}

/* ------------------------------------------------------------------ */
/* 4 — Replay & playbook                                               */
/* ------------------------------------------------------------------ */

/**
 * Replay progress `p` runs 0→1 as the scrubber travels t0→merge (64% of the
 * track). The fork diagram is revealed by a clip rect whose right edge tracks
 * the scrubber, so branches draw themselves as the head passes.
 */
const REPLAY_END = 0.64; // track fraction where the merge sits
const MARKS = [
  { at: 0.22, label: "fork", hot: false },
  { at: 0.41, label: "checkpoint", hot: true },
  { at: 0.64, label: "merge", hot: true },
] as const;
const DIAGRAM_X0 = 12;
const DIAGRAM_X_MERGE = 264;

const step = (v: number, at: number, lo: number, hi = 1) => (v >= at ? hi : lo);

function ForkDiagram({ p }: { p: MotionValue<number> }) {
  const clipW = useTransform(p, (v) => DIAGRAM_X0 + v * (DIAGRAM_X_MERGE - DIAGRAM_X0) + 4);
  const forkT = MARKS[0].at / REPLAY_END;
  const labelB = useTransform(p, (v) => step(v, forkT + 0.12, 0));
  const labelA = useTransform(p, (v) => step(v, forkT + 0.12, 0, 0.9));
  const tail = useTransform(p, (v) => step(v, 1, 0, 1));
  return (
    <svg viewBox="0 0 320 84" className="h-auto w-full" aria-hidden>
      <defs>
        <clipPath id="replay-clip">
          <motion.rect x="0" y="0" height="84" style={{ width: clipW }} />
        </clipPath>
      </defs>
      {/* main track — always visible */}
      <line x1="12" y1="42" x2="308" y2="42" stroke="#3a3a3a" strokeWidth="2" />
      <rect x="8" y="38" width="8" height="8" fill="#F5F3EE" />

      <g clipPath="url(#replay-clip)">
        {/* branch B (merged) */}
        <path
          d="M96 42 C120 42 120 18 144 18 L216 18 C240 18 240 42 264 42"
          fill="none"
          stroke="#E85D33"
          strokeWidth="2"
        />
        {/* branch A (archived) */}
        <path
          d="M96 42 C120 42 120 66 144 66 L232 66"
          fill="none"
          stroke="#5e5c57"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <rect x="92" y="38" width="8" height="8" fill="#F5F3EE" />
        <rect x="260" y="38" width="8" height="8" fill="#F5F3EE" />
        <rect x="140" y="14" width="8" height="8" fill="#E85D33" />
        <rect x="212" y="14" width="8" height="8" fill="#E85D33" />
        <rect x="228" y="62" width="8" height="8" fill="#5e5c57" />
      </g>
      {/* after merge, main continues */}
      <motion.rect x="304" y="38" width="8" height="8" fill="#F5F3EE" style={{ opacity: tail }} />

      <motion.text
        x="150"
        y="10"
        fill="#E85D33"
        fontSize="9"
        fontFamily="ui-monospace, monospace"
        style={{ opacity: labelB }}
      >
        branch B · merged
      </motion.text>
      <motion.text
        x="150"
        y="80"
        fill="#8b8880"
        fontSize="9"
        fontFamily="ui-monospace, monospace"
        style={{ opacity: labelA }}
      >
        branch A · archived
      </motion.text>
    </svg>
  );
}

function ReplayMarker({
  p,
  at,
  hot,
}: {
  p: MotionValue<number>;
  at: number;
  hot: boolean;
}) {
  const reached = useTransform(p, (v) => step(v, at / REPLAY_END, 0));
  return (
    <span
      className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 border border-white/40 bg-[var(--surface-dark)]"
      style={{ left: `${at * 100}%` }}
    >
      <motion.span
        className={`absolute -inset-px border ${
          hot ? "border-[var(--accent)]" : "border-white/80"
        } bg-[var(--surface-dark)]`}
        style={{ opacity: reached }}
      />
    </span>
  );
}

export function PanelReplay() {
  const ref = useRef<HTMLDivElement>(null);
  const { enabled } = useAmbientEnabled(ref, 0.3);
  const p = useMotionValue(1);

  useEffect(() => {
    if (!enabled) {
      p.set(1);
      return;
    }
    // hold at start · travel · hold at end · restart (replay snaps back)
    const controls = animate(p, [0, 0, 1, 1], {
      duration: 10,
      times: [0, 0.07, 0.7, 1],
      ease: "linear",
      repeat: Infinity,
    });
    return () => controls.stop();
  }, [enabled, p]);

  const fillW = useTransform(p, (v) => `${v * REPLAY_END * 100}%`);
  const headL = useTransform(p, (v) => `${v * REPLAY_END * 100}%`);
  const done = useTransform(p, (v) => step(v, 1, 0.35));
  const forkLbl = useTransform(p, (v) => step(v, MARKS[0].at / REPLAY_END, 0.55));
  const cpLbl = useTransform(p, (v) => step(v, MARKS[1].at / REPLAY_END, 0.55));
  const mergeLbl = useTransform(p, (v) => step(v, 1, 0.55));

  return (
    <div ref={ref}>
      <PanelChrome
        title="Replay & playbook"
        status={<DarkBadge>Read-only</DarkBadge>}
      >
        <Label>Timeline</Label>
        <div className="mt-3">
          <div className="relative h-1.5 bg-white/10">
            <motion.div
              className="absolute inset-y-0 left-0 bg-[var(--accent)]"
              style={{ width: fillW }}
            />
            {MARKS.map((m) => (
              <ReplayMarker key={m.at} p={p} at={m.at} hot={m.hot} />
            ))}
            {/* scrubber head */}
            <motion.span
              aria-hidden
              className="absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-[#F5F3EE] shadow-[0_0_8px_rgba(232,93,51,0.9)]"
              style={{ left: headL }}
            />
          </div>
          <div className="mt-2 grid grid-cols-4 font-mono text-[9px] text-[color:var(--text-muted-on-dark)]">
            <span>t0 · setup</span>
            <motion.span className="text-center" style={{ opacity: forkLbl }}>
              fork
            </motion.span>
            <motion.span
              className="text-center text-[color:var(--accent)]"
              style={{ opacity: cpLbl }}
            >
              checkpoint
            </motion.span>
            <motion.span className="text-right" style={{ opacity: mergeLbl }}>
              merge
            </motion.span>
          </div>
        </div>

        <div className="mt-4 rounded-none border border-[var(--border-dark)] bg-white/[0.03] p-3">
          <ForkDiagram p={p} />
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
          <motion.div
            className="rounded-none border border-[var(--border-dark)] bg-white/[0.03] px-3 py-2.5"
            style={{ opacity: done }}
          >
            <p className="font-mono text-[9px] uppercase tracking-wide text-[color:var(--text-muted-on-dark)]">
              Merge summary
            </p>
            <p className="mt-1 text-[12px] text-[color:var(--text-on-dark)]">
              Branch B → main · A archived ·{" "}
              <span className="text-[color:var(--accent)]">2 decisions</span>{" "}
              recorded
            </p>
          </motion.div>
          <motion.div style={{ opacity: done }}>
            <Button
              type="button"
              tabIndex={-1}
              className="h-9 w-full rounded-none bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] sm:w-auto"
            >
              Extract playbook
            </Button>
          </motion.div>
        </div>
      </PanelChrome>
    </div>
  );
}

export const LIFECYCLE_PANELS = [
  PanelBuild,
  PanelRun,
  PanelGovern,
  PanelReplay,
] as const;
