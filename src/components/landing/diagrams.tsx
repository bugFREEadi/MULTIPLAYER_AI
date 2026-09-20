"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { useStageLoop } from "./ambient-loop";
import {
  Breathe,
  Caret,
  Diagram,
  EASE,
  LiveDot,
  draw,
  rise,
  settle,
  stagger,
  useDiagramLive,
} from "./motion-kit";

/* ------------------------------------------------------------------ */
/* Problem: private chat chaos → shared session OS                     */
/* ------------------------------------------------------------------ */

const CHAOS = [
  { t: "Slack thread #47", meta: "pasted answer · 3 edits" },
  { t: "Screenshot → email legal", meta: "waiting 2 days" },
  { t: "New Claude tab", meta: "context lost" },
  { t: "“Which version did we ship?”", meta: "nobody knows" },
];

const AGENT_TOKENS = [
  "Postgres wins on audit joins",
  "Postgres wins on audit joins; Dynamo on write fan-out",
  "Postgres wins on audit joins; Dynamo on write fan-out — tradeoff on ops",
];

const CURSORS = [
  // positions chosen to sit in the panel's empty zones, not over copy
  { name: "Ada", color: "#E85D33", x: "76%", y: "27%", drift: [0, 3, -2, 0] },
  { name: "Priya", color: "#F5F3EE", x: "80%", y: "50%", drift: [0, -3, 2, 0] },
  { name: "Sam", color: "#A8A59E", x: "40%", y: "81%", drift: [0, 2, 3, 0] },
];

/** Small "broken" X that draws itself on. */
function BrokenMark() {
  return (
    <svg viewBox="0 0 12 12" className="size-3 shrink-0" aria-hidden>
      <motion.path
        variants={draw}
        d="M2 2 L10 10 M10 2 L2 10"
        fill="none"
        stroke="var(--text-faint)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PresenceCursor({
  name,
  color,
  x,
  y,
  drift,
}: (typeof CURSORS)[number]) {
  const live = useDiagramLive();
  return (
    <motion.div
      className="pointer-events-none absolute z-10"
      style={{ left: x, top: y }}
      variants={{
        hidden: { opacity: 0, scale: 0.6, x: -6, y: -6 },
        show: { opacity: 1, scale: 1, x: 0, y: 0, transition: { duration: 0.4, ease: EASE } },
      }}
    >
      <motion.div
        animate={live ? { x: drift, y: drift.map((d) => -d * 0.6) } : { x: 0, y: 0 }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        className="flex items-start"
      >
        <svg viewBox="0 0 12 14" className="size-3" aria-hidden>
          <path d="M1 1 L11 7 L6.5 8 L4 13 Z" fill={color} stroke="#0a0a0a" strokeWidth="0.8" />
        </svg>
        <span
          className="ml-0.5 mt-2 rounded-sm px-1 py-px text-[8px] font-semibold leading-none"
          style={{ background: color, color: color === "#E85D33" ? "#fff" : "#141414" }}
        >
          {name}
        </span>
      </motion.div>
    </motion.div>
  );
}

function SessionSide() {
  const live = useDiagramLive();
  const tok = useStageLoop<0 | 1 | 2>(
    [
      { stage: 0, ms: 3000 },
      { stage: 1, ms: 3000 },
      { stage: 2, ms: 3400 },
    ],
    live,
    2
  );
  return (
    <motion.div
      variants={stagger(0.08, 0.85)}
      className="relative flex flex-col rounded-lg border border-[var(--border-dark)] bg-[var(--surface-dark)] text-[var(--text-on-dark)] shadow-[0_24px_60px_rgba(0,0,0,0.18)]"
    >
      <motion.div
        variants={rise}
        className="flex items-center justify-between border-b border-[var(--border-dark)] px-4 py-2.5"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted-on-dark)]">
          Shared session OS
        </p>
        <motion.span
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]"
          variants={{
            hidden: { opacity: 0, scale: 0.8 },
            show: {
              opacity: 1,
              scale: [0.8, 1.12, 1],
              transition: { duration: 0.6, ease: EASE, times: [0, 0.6, 1] },
            },
          }}
        >
          <LiveDot className="size-1.5" />
          <Breathe min={0.6} duration={3.6}>
            Live
          </Breathe>
        </motion.span>
      </motion.div>

      <div className="relative flex flex-1 flex-col p-4">
        <motion.div
          variants={rise}
          className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-dark)] bg-white/[0.04] px-3 py-2"
        >
          <span className="truncate font-mono text-[11px] text-[var(--text-on-dark)]">
            /sessions/arch-decision-042
          </span>
          <span className="flex -space-x-1">
            {["#E85D33", "#F5F3EE", "#A8A59E"].map((c) => (
              <span
                key={c}
                className="size-3.5 rounded-sm border border-[var(--surface-dark)]"
                style={{ background: c }}
              />
            ))}
          </span>
        </motion.div>

        <div className="mt-3 space-y-1.5">
          <motion.div
            variants={rise}
            className="rounded-md border border-[var(--border-dark)] bg-white/[0.03] px-3 py-1.5"
          >
            <p className="text-[9px] uppercase tracking-wide text-[var(--text-muted-on-dark)]">
              Pilot · Ada
            </p>
            <p className="text-[11px] text-[var(--text-on-dark)]">
              Compare Postgres vs Dynamo.
            </p>
          </motion.div>
          <motion.div
            variants={rise}
            className="rounded-md border border-[var(--border-dark)] bg-white/[0.03] px-3 py-1.5"
          >
            <p className="text-[9px] uppercase tracking-wide text-[var(--text-muted-on-dark)]">
              Agent · streaming
            </p>
            <p className="min-h-[2rem] text-[11px] leading-4 text-[var(--text-on-dark)]">
              {AGENT_TOKENS[tok]}
              {tok < 2 ? "…" : "."}
              <Caret className="h-2.5" />
            </p>
          </motion.div>
          <motion.div
            variants={rise}
            className="rounded-md border border-[var(--accent)]/45 bg-[var(--accent-soft)] px-3 py-1.5"
          >
            <p className="text-[9px] uppercase tracking-wide text-[var(--accent)]">
              Checkpoint
            </p>
            <p className="text-[11px] text-[var(--text-on-dark)]">
              production deploy — awaiting Reviewer
            </p>
          </motion.div>
        </div>

        <motion.div
          variants={rise}
          className="mt-auto flex items-center justify-between border-t border-[var(--border-dark)] pt-3 text-[10px] text-[var(--text-muted-on-dark)]"
        >
          <span>One URL · roles · replay · memory</span>
          <span className="text-[var(--accent)]">live</span>
        </motion.div>

        {/* presence cursors land after the UI */}
        <motion.div variants={stagger(0.12, 0.35)} className="absolute inset-0">
          {CURSORS.map((c) => (
            <PresenceCursor key={c.name} {...c} />
          ))}
        </motion.div>
      </div>
    </motion.div>
  );
}

export function ChaosVsSessionDiagram() {
  return (
    <Diagram parallax={2} amount={0.35}>
      <div className="relative grid gap-4 sm:grid-cols-2 sm:items-stretch">
        {/* LEFT — private chat chaos */}
        <motion.div
          variants={stagger(0.09)}
          className="flex flex-col rounded-lg border border-[var(--border)] bg-[var(--bg-white)] shadow-[0_12px_40px_rgba(20,20,20,0.05)]"
        >
          <motion.div
            variants={rise}
            className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-faint)]">
              Private chat chaos
            </p>
            <span className="size-1.5 rounded-full bg-[var(--text-faint)]/50" />
          </motion.div>
          <div className="flex flex-1 flex-col p-4">
            <div className="space-y-2">
              {CHAOS.map((row, i) => (
                <motion.div
                  key={row.t}
                  variants={{
                    hidden: { opacity: 0, y: 10, rotate: 0 },
                    show: {
                      opacity: 1,
                      y: 0,
                      rotate: i % 2 === 0 ? -0.8 : 0.6,
                      transition: { duration: 0.45, ease: EASE },
                    },
                  }}
                  className="flex items-start justify-between gap-3 rounded-md border border-dashed border-[var(--text-faint)]/40 bg-[var(--bg-soft)] px-3 py-2"
                  style={{ marginLeft: i * 8 }}
                >
                  <div>
                    <p className="text-xs font-medium text-[var(--text)]">{row.t}</p>
                    <p className="mt-0.5 text-[10px] text-[var(--text-faint)]">{row.meta}</p>
                  </div>
                  <span className="mt-0.5">
                    <BrokenMark />
                  </span>
                </motion.div>
              ))}
            </div>
            <motion.div
              variants={rise}
              className="mt-auto flex items-center justify-between border-t border-[var(--border)] pt-3 text-[10px] text-[var(--text-faint)]"
            >
              <span>4 tools · 0 record</span>
              <span>no replay</span>
            </motion.div>
          </div>
        </motion.div>

        {/* divider arrow — draws itself, desktop only */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 z-10 hidden -translate-x-1/2 -translate-y-1/2 sm:block"
          variants={stagger(0, 0.6)}
        >
          <motion.span
            variants={{
              hidden: { opacity: 0, scale: 0.8 },
              show: { opacity: 1, scale: 1, transition: { duration: 0.3 } },
            }}
            className="flex size-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)]"
          >
            <svg viewBox="0 0 24 24" className="size-4 text-[var(--text-muted)]" aria-hidden>
              <motion.path
                variants={draw}
                d="M4 12 H19 M14 7 L19 12 L14 17"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </motion.span>
        </motion.div>

        {/* RIGHT — shared session OS */}
        <SessionSide />
      </div>
    </Diagram>
  );
}

export function CheckpointDiagram() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const steps = [
    "Agent action",
    "Policy match",
    "Pause card",
    "Approve / Reject",
    "Resume",
  ];

  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setActive((a) => (a + 1) % steps.length), 1600);
    return () => clearInterval(id);
  }, [reduce, steps.length]);

  return (
    <div className="rounded-2xl border border-[var(--border-dark)] bg-[var(--surface-dark-2)] p-4">
      <p className="text-xs uppercase tracking-wide text-[var(--text-muted-on-dark)]">
        Checkpoint flow
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <motion.div
              animate={{
                scale: active === i ? 1.05 : 1,
                borderColor:
                  active === i ? "var(--accent)" : "rgba(255,255,255,0.1)",
              }}
              className="rounded-lg border bg-white/5 px-3 py-2 text-xs text-[var(--text-on-dark)]"
            >
              {s}
            </motion.div>
            {i < steps.length - 1 ? (
              <span className="text-[var(--text-muted-on-dark)]">→</span>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] p-3">
        <p className="text-xs text-[var(--accent)]">Checkpoint required</p>
        <div className="mt-2 flex gap-2">
          {["Approve", "Reject", "Modify"].map((a) => (
            <span
              key={a}
              className="rounded-md bg-black/20 px-2 py-1 text-[10px] text-[var(--text-on-dark)]"
            >
              {a}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Control plane visuals — each has enter + a unique idle loop         */
/* ------------------------------------------------------------------ */

const BRANCH_A = "M160 70 C200 70 210 30 250 30 H340";
const BRANCH_B = "M160 70 C200 70 210 110 250 110 H340";

function BranchScene() {
  const live = useDiagramLive();
  return (
    <svg viewBox="0 0 360 140" className="h-auto w-full overflow-visible" aria-hidden>
      <motion.g variants={stagger(0.18)}>
        <motion.path variants={draw} d="M20 70 H160" fill="none" stroke="#F5F3EE" strokeWidth="2.5" />
        <motion.path variants={draw} d={BRANCH_A} fill="none" stroke="#A8A59E" strokeWidth="2.5" />
        <motion.path variants={draw} d={BRANCH_B} fill="none" stroke="#E85D33" strokeWidth="2.5" />
      </motion.g>
      {/* packet running the active branch */}
      <motion.path
        d={BRANCH_B}
        fill="none"
        stroke="#ffb08a"
        strokeWidth="3.5"
        strokeLinecap="round"
        initial={{ pathLength: 0.07, pathOffset: 0, opacity: 0 }}
        animate={live ? { pathOffset: [0, 0.93], opacity: [0, 1, 1, 0] } : { opacity: 0 }}
        transition={{ duration: 3.6, repeat: Infinity, repeatDelay: 0.8, ease: "easeInOut", times: [0, 0.1, 0.85, 1] }}
      />
      <motion.g variants={stagger(0.1, 0.5)}>
        {[
          { x: 20, y: 70, c: "#F5F3EE" },
          { x: 160, y: 70, c: "#F5F3EE" },
          { x: 340, y: 30, c: "#A8A59E" },
          { x: 340, y: 110, c: "#E85D33" },
        ].map((n, i) => (
          <motion.circle key={i} variants={settle} cx={n.x} cy={n.y} r="5" fill={n.c} style={{ transformOrigin: `${n.x}px ${n.y}px` }} />
        ))}
      </motion.g>
      {/* merge node halo */}
      <motion.circle
        cx="340"
        cy="110"
        r="5"
        fill="none"
        stroke="#E85D33"
        strokeWidth="1.2"
        style={{ transformOrigin: "340px 110px" }}
        animate={live ? { scale: [1, 2.4], opacity: [0.7, 0] } : { opacity: 0 }}
        transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 2.8, ease: "easeOut", delay: 3.2 }}
      />
      <text x="24" y="58" fill="#A8A59E" fontSize="11">Main</text>
      <text x="256" y="22" fill="#A8A59E" fontSize="11">Branch A</text>
      <text x="256" y="128" fill="#A8A59E" fontSize="11">Branch B → Merge</text>
    </svg>
  );
}

export function BranchDiagram() {
  return (
    <Diagram parallax={2}>
      <BranchScene />
    </Diagram>
  );
}

/* Handoff: US works → pauses at checkpoint → India resumes → loop */
type HandoffStage = 0 | 1 | 2 | 3;
function HandoffScene() {
  const live = useDiagramLive();
  const stage = useStageLoop<HandoffStage>(
    [
      { stage: 0, ms: 1800 }, // US working: 20% → 48%
      { stage: 1, ms: 2200 }, // paused at checkpoint
      { stage: 2, ms: 1800 }, // India resumes: 48% → 100%
      { stage: 3, ms: 1600 }, // done, hold
    ],
    live,
    3
  );
  const width = stage === 0 ? "48%" : stage === 1 ? "48%" : "100%";
  return (
    <div className="rounded-xl border border-[var(--border-dark)] bg-[var(--surface-dark-2)] p-4">
      <motion.div variants={stagger(0.08)}>
        <motion.div variants={rise} className="flex items-center justify-between text-[10px] uppercase tracking-wide">
          <span className={`transition-colors duration-500 ${stage === 0 ? "text-[var(--text-on-dark)]" : "text-[var(--text-muted-on-dark)]"}`}>US · 6:00pm</span>
          <span className={`transition-colors duration-500 ${stage === 1 ? "text-[var(--accent)]" : "text-[var(--text-muted-on-dark)]"}`}>Pause</span>
          <span className={`transition-colors duration-500 ${stage >= 2 ? "text-[var(--text-on-dark)]" : "text-[var(--text-muted-on-dark)]"}`}>India · 9:30am</span>
        </motion.div>
        <motion.div variants={rise} className="relative mt-3 h-2 rounded-full bg-white/10">
          <motion.div
            className="h-full rounded-full bg-[var(--accent)]"
            initial={false}
            animate={{ width: live ? width : "100%" }}
            transition={{ duration: stage === 0 || stage === 2 ? 1.6 : 0.3, ease: "easeInOut" }}
          />
          {/* checkpoint marker */}
          <span className="absolute left-[48%] top-1/2 -translate-x-1/2 -translate-y-1/2">
            <span className={`block size-3 rounded-sm border bg-[var(--surface-dark-2)] transition-colors duration-300 ${stage === 1 ? "border-[var(--accent)]" : "border-white/40"}`} />
            {live && stage === 1 && (
              <motion.span
                className="absolute -inset-1 rounded-sm border border-[var(--accent)]"
                initial={{ opacity: 0.8, scale: 0.8 }}
                animate={{ opacity: 0, scale: 1.8 }}
                transition={{ duration: 1.1, repeat: Infinity, ease: "easeOut" }}
              />
            )}
          </span>
        </motion.div>
        <motion.div
          variants={rise}
          className="mt-4 rounded-xl border border-[var(--border-dark)] bg-white/[0.04] p-3"
          animate={live ? { opacity: stage === 0 ? 0.55 : 1 } : { opacity: 1 }}
          transition={{ duration: 0.4 }}
        >
          <p className="text-xs font-medium text-[var(--accent)]">
            {stage >= 2 ? "Handoff brief · picked up" : "Handoff brief"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted-on-dark)]">
            Checkpoint waiting on legal. Branch B explores clause language. Resume with reviewer role.
          </p>
        </motion.div>
      </motion.div>
    </div>
  );
}

export function HandoffDiagram() {
  return (
    <Diagram parallax={2}>
      <HandoffScene />
    </Diagram>
  );
}

/* Tool mesh: agent hub, four tools, packets out to each in turn */
const TOOLS = ["GitHub", "Linear", "Notion", "Slack"];
function ToolMeshScene() {
  const live = useDiagramLive();
  const active = useStageLoop<0 | 1 | 2 | 3>(
    TOOLS.map((_, i) => ({ stage: i as 0 | 1 | 2 | 3, ms: 1500 })),
    live,
    0
  );
  const cx = 160;
  const cy = 88;
  const pos = TOOLS.map((_, i) => {
    const a = (i / TOOLS.length) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + Math.cos(a) * 112, y: cy + Math.sin(a) * 60 };
  });
  return (
    <svg viewBox="0 0 320 176" className="mx-auto h-auto w-full max-w-sm" aria-hidden>
      <motion.g variants={stagger(0.08)}>
        {pos.map((p, i) => (
          <motion.line key={`l${i}`} variants={draw} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="rgba(245,243,238,0.22)" strokeWidth="1.2" />
        ))}
      </motion.g>
      {/* packets */}
      {pos.map((p, i) => (
        <motion.circle
          key={`p${i}`}
          r="2.6"
          fill="#E85D33"
          initial={{ cx, cy, opacity: 0 }}
          animate={
            live && active === i
              ? { cx: [cx, p.x], cy: [cy, p.y], opacity: [0, 1, 1, 0] }
              : { cx, cy, opacity: 0 }
          }
          transition={{ duration: 1.1, ease: "easeInOut", times: [0, 0.15, 0.85, 1] }}
        />
      ))}
      {/* hub */}
      <motion.g variants={settle} style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <motion.rect
          x={cx - 32}
          y={cy - 20}
          width="64"
          height="40"
          rx="10"
          fill="rgba(232,93,51,0.12)"
          stroke="#E85D33"
          strokeOpacity="0.5"
          animate={live ? { strokeOpacity: [0.5, 0.9, 0.5] } : { strokeOpacity: 0.5 }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        />
        <text x={cx} y={cy + 4} textAnchor="middle" fill="#E85D33" fontSize="11" fontWeight="600">Agent</text>
      </motion.g>
      {/* tools */}
      <motion.g variants={stagger(0.08, 0.3)}>
        {pos.map((p, i) => {
          const hot = live && active === i;
          const w = TOOLS[i].length * 6.4 + 18;
          return (
            <motion.g key={TOOLS[i]} variants={settle} style={{ transformOrigin: `${p.x}px ${p.y}px` }}>
              <motion.rect
                x={p.x - w / 2}
                y={p.y - 12}
                width={w}
                height="24"
                rx="7"
                fill="#1a1a1a"
                stroke={hot ? "#E85D33" : "rgba(255,255,255,0.12)"}
                animate={{ scale: hot ? 1.06 : 1 }}
                transition={{ duration: 0.3 }}
                style={{ transformOrigin: `${p.x}px ${p.y}px` }}
              />
              <text x={p.x} y={p.y + 3.5} textAnchor="middle" fill={hot ? "#F5F3EE" : "#c8c5be"} fontSize="10">
                {TOOLS[i]}
              </text>
            </motion.g>
          );
        })}
      </motion.g>
    </svg>
  );
}

export function ToolMeshDiagram() {
  return (
    <Diagram parallax={3}>
      <ToolMeshScene />
    </Diagram>
  );
}

export function MemoryNodesDiagram() {
  const nodes = [
    { label: "Decision", x: "10%", y: "20%", accent: true },
    { label: "Person", x: "70%", y: "15%", accent: false },
    { label: "Project", x: "55%", y: "65%", accent: false },
    { label: "Constraint", x: "15%", y: "70%", accent: false },
  ];
  return (
    <div className="relative h-40 overflow-hidden rounded-xl border border-[var(--border-dark)] bg-[var(--surface-dark-2)]">
      <svg className="absolute inset-0 h-full w-full">
        <line x1="20%" y1="28%" x2="70%" y2="22%" stroke="rgba(245,243,238,0.25)" />
        <line x1="75%" y1="25%" x2="60%" y2="65%" stroke="rgba(245,243,238,0.25)" />
        <line x1="55%" y1="70%" x2="25%" y2="75%" stroke="rgba(245,243,238,0.25)" />
        <line x1="22%" y1="70%" x2="20%" y2="30%" stroke="rgba(232,93,51,0.45)" />
      </svg>
      {nodes.map((n) => (
        <div
          key={n.label}
          className="absolute rounded-full border px-2 py-1 text-[10px]"
          style={{
            left: n.x,
            top: n.y,
            borderColor: n.accent ? "var(--accent)" : "rgba(255,255,255,0.2)",
            background: n.accent ? "var(--accent-soft)" : "rgba(255,255,255,0.06)",
            color: n.accent ? "var(--accent)" : "var(--text-on-dark)",
          }}
        >
          {n.label}
        </div>
      ))}
      <p className="absolute bottom-2 left-2 text-[10px] text-[var(--text-muted-on-dark)]">
        Recalled into session
      </p>
    </div>
  );
}

/* Roles: matrix with a quiet diagonal breathe on granted permissions */
function RolesScene() {
  const live = useDiagramLive();
  const roles = ["Pilot", "Reviewer", "Observer", "Auditor"];
  const perms = ["Write", "Suggest", "Approve", "Audit"];
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border-dark)]">
      <table className="w-full text-left text-[10px]">
        <thead className="bg-white/5 text-[var(--text-muted-on-dark)]">
          <tr>
            <th className="px-2 py-1.5">Role</th>
            {perms.map((p) => (
              <th key={p} className="px-2 py-1.5">{p}</th>
            ))}
          </tr>
        </thead>
        <motion.tbody variants={stagger(0.07)}>
          {roles.map((r, ri) => (
            <motion.tr key={r} variants={rise} className="border-t border-[var(--border-dark)]">
              <td className="px-2 py-1.5 text-[var(--text-on-dark)]">{r}</td>
              {perms.map((_, pi) => {
                const granted = pi <= 3 - ri;
                return (
                  <td key={pi} className="px-2 py-1.5">
                    {granted ? (
                      <motion.span
                        className="inline-block size-2 rounded-full bg-[var(--accent)]"
                        animate={live ? { opacity: [0.55, 1, 0.55], scale: [1, 1.25, 1] } : { opacity: 1 }}
                        transition={{ duration: 3.2, delay: (ri + pi) * 0.22, repeat: Infinity, ease: "easeInOut" }}
                      />
                    ) : (
                      <span className="inline-block size-2 rounded-full bg-white/15" />
                    )}
                  </td>
                );
              })}
            </motion.tr>
          ))}
        </motion.tbody>
      </table>
    </div>
  );
}

export function RolesMatrix() {
  return (
    <Diagram parallax={0}>
      <RolesScene />
    </Diagram>
  );
}

/* Context spine: items stagger in, a recall highlight walks the list */
const SPINE = [
  "PR #842 — auth middleware",
  "Linear ENG-204 — soft-lock policy",
  "Decision — prefer Postgres for audit joins",
];
function ContextSpineScene() {
  const live = useDiagramLive();
  const hot = useStageLoop<0 | 1 | 2>(
    SPINE.map((_, i) => ({ stage: i as 0 | 1 | 2, ms: 2600 })),
    live,
    2
  );
  return (
    <motion.ul variants={stagger(0.09)} className="space-y-2 text-xs">
      {SPINE.map((item, i) => {
        const on = live && hot === i;
        return (
          <motion.li
            key={item}
            variants={rise}
            className={`flex items-center rounded-lg border px-3 py-2 transition-colors duration-500 ${
              on
                ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--text-on-dark)]"
                : "border-[var(--border-dark)] bg-white/[0.04] text-[var(--text-muted-on-dark)]"
            }`}
          >
            <motion.span
              className="mr-2 text-[var(--accent)]"
              animate={on ? { x: [0, 2, 0], y: [0, -2, 0] } : { x: 0, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              ↗
            </motion.span>
            {item}
            {on && (
              <span className="ml-auto font-mono text-[9px] uppercase tracking-wide text-[var(--accent)]">
                recalled
              </span>
            )}
          </motion.li>
        );
      })}
    </motion.ul>
  );
}

export function ContextSpineList() {
  return (
    <Diagram parallax={0}>
      <ContextSpineScene />
    </Diagram>
  );
}

/* Analytics: bars grow in, then breathe; ring sweeps; cost ticks */
const BARS = [30, 50, 40, 70, 55, 85, 60];
function AnalyticsScene() {
  const live = useDiagramLive();
  const tick = useStageLoop<0 | 1 | 2 | 3>(
    [0, 1, 2, 3].map((i) => ({ stage: i as 0 | 1 | 2 | 3, ms: 1400 })),
    live,
    0
  );
  const cost = (12.4 + tick * 0.03).toFixed(2);
  return (
    <motion.div variants={stagger(0.08)} className="grid grid-cols-2 gap-2">
      <motion.div variants={rise} className="rounded-lg bg-white/[0.06] p-3">
        <p className="text-[10px] text-[var(--text-muted-on-dark)]">Resolved decisions</p>
        <div className="mt-2 flex h-10 items-end gap-0.5">
          {BARS.map((h, i) => (
            <motion.div
              key={i}
              className={`flex-1 origin-bottom rounded-t ${i === 5 ? "bg-[var(--accent)]" : "bg-white/70"}`}
              style={{ height: `${h}%` }}
              variants={{ hidden: { scaleY: 0 }, show: { scaleY: 1, transition: { duration: 0.5, ease: EASE } } }}
              animate={live ? { scaleY: [1, 1 + ((i * 3) % 4) * 0.03, 1] } : undefined}
              transition={{ duration: 2.4 + i * 0.3, repeat: Infinity, ease: "easeInOut" }}
            />
          ))}
        </div>
      </motion.div>
      <motion.div variants={rise} className="rounded-lg bg-white/[0.06] p-3">
        <p className="text-[10px] text-[var(--text-muted-on-dark)]">Approvals vs interventions</p>
        <div className="mt-2 flex items-center gap-3">
          <svg viewBox="0 0 40 40" className="size-10" aria-hidden>
            <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="4" />
            <motion.circle
              cx="20"
              cy="20"
              r="16"
              fill="none"
              stroke="#E85D33"
              strokeWidth="4"
              strokeLinecap="round"
              style={{ transformOrigin: "20px 20px", rotate: -90 }}
              variants={{ hidden: { pathLength: 0 }, show: { pathLength: 0.28, transition: { duration: 0.9, ease: EASE } } }}
              animate={live ? { rotate: [-90, 270], pathLength: 0.28 } : undefined}
              transition={{ rotate: { duration: 14, repeat: Infinity, ease: "linear" }, pathLength: { duration: 0.4 } }}
            />
          </svg>
          <div className="text-[10px] text-[var(--text-muted-on-dark)]">
            <div>72% approvals</div>
            <div>28% interventions</div>
          </div>
        </div>
      </motion.div>
      <motion.div variants={rise} className="flex items-center justify-between rounded-lg bg-white/[0.06] p-3 text-[10px] text-[var(--text-muted-on-dark)]">
        <span>Cost meter</span>
        <span className="tabular-nums text-[var(--text-on-dark)]">${cost}</span>
      </motion.div>
      <motion.div variants={rise} className="flex items-center justify-between rounded-lg bg-white/[0.06] p-3 text-[10px] text-[var(--text-muted-on-dark)]">
        <span>Active pilots</span>
        <span className="flex items-center gap-1.5 text-[var(--text-on-dark)]">
          <LiveDot className="size-1.5" />3
        </span>
      </motion.div>
    </motion.div>
  );
}

export function AnalyticsMini() {
  return (
    <Diagram parallax={0}>
      <AnalyticsScene />
    </Diagram>
  );
}

export function PresenceMini() {
  return (
    <div className="rounded-xl border border-[var(--border-dark)] bg-[var(--surface-dark-2)] p-3">
      <div className="flex -space-x-2">
        {["#e85d33", "#f5f3ee", "#a8a59e"].map((c) => (
          <span
            key={c}
            className="size-6 rounded-full border-2 border-[var(--surface-dark)]"
            style={{ background: c }}
          />
        ))}
      </div>
      <p className="mt-2 text-[10px] text-[var(--text-muted-on-dark)]">
        3 online · 1 piloting
      </p>
    </div>
  );
}
