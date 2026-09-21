"use client";

import { motion } from "framer-motion";
import { useState } from "react";
import {
  Diagram,
  draw,
  settle,
  stagger,
  useDiagramLive,
  useReduceMotionSafe,
} from "./motion-kit";

/**
 * Pillar card isometrics — shared visual family:
 * dark well + faint iso grid + nodes/dots + thin grey strokes + one orange accent.
 * Enter + idle + hover via Framer; idle gated by useDiagramLive / reduced-motion.
 */

const CREAM = "#f5f3ee";
const MUTED = "#a8a59e";
const GRID = "#242424";
const ACCENT = "#E85D33";

/** Shared timing so all three cards feel like one system. */
const IDLE = 2.5;
const ENTER = 0.5;

/* ---------------------------- shared: iso grid ---------------------------- */

function IsoGrid({ cx = 200, cy = 24, w = 20, h = 10, n = 12 }) {
  const lines: string[] = [];
  for (let k = 0; k <= n; k++) {
    const ax = cx + (0 - k) * w;
    const ay = cy + (0 + k) * h;
    const bx = cx + (n - k) * w;
    const by = cy + (n + k) * h;
    lines.push(`M${ax} ${ay} L${bx} ${by}`);
    const cx2 = cx + (k - 0) * w;
    const cy2 = cy + (k + 0) * h;
    const dx = cx + (k - n) * w;
    const dy = cy + (k + n) * h;
    lines.push(`M${cx2} ${cy2} L${dx} ${dy}`);
  }
  return <path d={lines.join(" ")} fill="none" stroke={GRID} strokeWidth="0.8" />;
}

function Frame({ children }: { children: React.ReactNode }) {
  // amount low enough that all three cards stay "live" when the row is on screen
  return (
    <Diagram className="h-full w-full" parallax={4} amount={0.2} once={false}>
      <svg
        viewBox="0 0 400 220"
        className="h-full w-full opacity-90 transition-opacity duration-300 group-hover/diagram:opacity-100"
        aria-hidden
      >
        <rect width="400" height="220" fill="#0a0a0a" />
        {children}
      </svg>
    </Diagram>
  );
}

/** Scene root: own whileInView so enter isn't blocked by the plain <svg> wrapper. */
function SceneRoot({ children }: { children: React.ReactNode }) {
  const reduce = useReduceMotionSafe();
  if (reduce) return <g>{children}</g>;
  return (
    <motion.g
      initial="hidden"
      whileInView="show"
      viewport={{ once: false, amount: 0.35 }}
      variants={{
        hidden: { opacity: 0, y: 10 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: ENTER, ease: "easeOut", when: "beforeChildren" },
        },
      }}
    >
      {children}
    </motion.g>
  );
}

/** Isometric puck node — shared by network + gate. */
function Puck({
  x,
  y,
  hub = false,
  accent = false,
  animateEnter = true,
}: {
  x: number;
  y: number;
  hub?: boolean;
  accent?: boolean;
  /** When false, render a plain <g> (reduced-motion / static frames). */
  animateEnter?: boolean;
}) {
  const rx = hub ? 13 : 9;
  const ry = rx / 2;
  const depth = hub ? 6 : 4;
  const stroke = accent || hub ? ACCENT : CREAM;
  const body = (
    <>
      <path
        d={`M${x - rx} ${y} v${depth} A${rx} ${ry} 0 0 0 ${x + rx} ${y + depth} v${-depth}`}
        fill="#0a0a0a"
        stroke={MUTED}
        strokeWidth="1"
        opacity="0.7"
      />
      <ellipse
        cx={x}
        cy={y}
        rx={rx}
        ry={ry}
        fill="#111"
        stroke={stroke}
        strokeWidth={hub || accent ? 1.5 : 1.2}
      />
      <circle cx={x} cy={y} r={hub ? 2.6 : 1.8} fill={stroke} />
    </>
  );
  if (!animateEnter) return <g>{body}</g>;
  return (
    <motion.g variants={settle} style={{ transformOrigin: `${x}px ${y}px` }}>
      {body}
    </motion.g>
  );
}

const drawEdge = draw;

/* --------------------------- 1 · co-pilot network ------------------------- */

type NetNode = { x: number; y: number; hub?: boolean };

const NET_NODES: NetNode[] = [
  { x: 200, y: 112, hub: true },
  { x: 118, y: 72 },
  { x: 292, y: 66 },
  { x: 96, y: 146 },
  { x: 306, y: 148 },
  { x: 212, y: 184 },
];
const NET_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [0, 5],
  [1, 3],
  [2, 4],
];

function NetworkScene({ hovered }: { hovered: boolean }) {
  const live = useDiagramLive();
  const reduce = useReduceMotionSafe();
  const hub = NET_NODES[0];
  const to = NET_NODES[2];

  if (reduce) {
    return (
      <g>
        <IsoGrid />
        {NET_EDGES.map(([a, b], i) => (
          <line
            key={i}
            x1={NET_NODES[a].x}
            y1={NET_NODES[a].y}
            x2={NET_NODES[b].x}
            y2={NET_NODES[b].y}
            stroke={i === 1 ? ACCENT : MUTED}
            strokeWidth={i === 1 ? 1.5 : 1.1}
            strokeLinecap="round"
            opacity={i === 1 ? 1 : 0.75}
          />
        ))}
        {NET_NODES.map((n, i) => (
          <Puck key={i} {...n} animateEnter={false} />
        ))}
      </g>
    );
  }

  return (
    <SceneRoot>
      <motion.g
        variants={{
          hidden: { opacity: 0 },
          show: { opacity: 1, transition: { duration: 0.4 } },
        }}
      >
        <IsoGrid />
      </motion.g>

      <motion.g variants={stagger(0.06, 0.08)}>
        {NET_EDGES.map(([a, b], i) => {
          const accent = i === 1;
          return (
            <motion.line
              key={`e-${i}`}
              variants={drawEdge}
              x1={NET_NODES[a].x}
              y1={NET_NODES[a].y}
              x2={NET_NODES[b].x}
              y2={NET_NODES[b].y}
              stroke={accent ? ACCENT : MUTED}
              strokeWidth={accent ? 1.5 : 1.1}
              strokeLinecap="round"
              opacity={accent ? 1 : 0.75}
            />
          );
        })}
      </motion.g>

      {/* accent path idle pulse */}
      <motion.line
        x1={hub.x}
        y1={hub.y}
        x2={to.x}
        y2={to.y}
        stroke={ACCENT}
        strokeWidth={hovered ? 3.2 : 2.6}
        strokeLinecap="round"
        initial={{ opacity: 0 }}
        animate={live ? { opacity: [0.15, 0.55, 0.15] } : { opacity: 0 }}
        transition={{ duration: IDLE, repeat: Infinity, ease: "easeInOut", delay: 0.8 }}
      />

      <motion.g variants={stagger(0.07, 0.2)}>
        {NET_NODES.map((n, i) => (
          <Puck key={i} {...n} />
        ))}
      </motion.g>

      {/* hub double-ring breathe */}
      <motion.ellipse
        cx={hub.x}
        cy={hub.y}
        rx={16}
        ry={8}
        fill="none"
        stroke={ACCENT}
        strokeWidth={hovered ? 1.4 : 1.1}
        style={{ transformOrigin: `${hub.x}px ${hub.y}px` }}
        initial={{ opacity: 0, scale: 1 }}
        animate={
          live
            ? { opacity: [0.55, 0.15, 0.55], scale: hovered ? [1, 1.18, 1] : [1, 1.12, 1] }
            : { opacity: 0.4, scale: 1 }
        }
        transition={{ duration: IDLE, repeat: Infinity, ease: "easeInOut", delay: 0.9 }}
      />
      <motion.ellipse
        cx={hub.x}
        cy={hub.y}
        rx={22}
        ry={11}
        fill="none"
        stroke={ACCENT}
        strokeWidth="0.8"
        style={{ transformOrigin: `${hub.x}px ${hub.y}px` }}
        initial={{ opacity: 0 }}
        animate={live ? { opacity: [0.35, 0, 0.35], scale: [1, 1.35, 1] } : { opacity: 0 }}
        transition={{ duration: IDLE + 0.5, repeat: Infinity, ease: "easeOut", delay: 1.1 }}
      />

      {/* soft ping along orange link every ~3s */}
      <motion.circle
        r={hovered ? 3.4 : 3}
        fill={ACCENT}
        stroke="#0a0a0a"
        strokeWidth="1"
        initial={{ opacity: 0 }}
        animate={
          live
            ? {
                cx: [hub.x, to.x, to.x],
                cy: [hub.y, to.y, to.y],
                opacity: [0, 1, 0],
              }
            : { opacity: 0 }
        }
        transition={{
          duration: 3,
          repeat: Infinity,
          ease: "easeInOut",
          times: [0, 0.55, 1],
          delay: 1.2,
        }}
      />
    </SceneRoot>
  );
}

export function PillarNetwork() {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      className="h-full w-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Frame>
        <NetworkScene hovered={hovered} />
      </Frame>
    </div>
  );
}

/* --------------------- 2 · checkpoint gate (replaces waves) --------------- */

/** Polyline through iso space: flow → gate → continue. Gate at index 3. */
const GATE_IDX = 3;
const GATE_PATH: { x: number; y: number }[] = [
  { x: 58, y: 148 },
  { x: 108, y: 118 },
  { x: 158, y: 98 },
  { x: 200, y: 112 }, // gate
  { x: 248, y: 98 },
  { x: 298, y: 118 },
  { x: 348, y: 148 },
];

function edgePath(a: { x: number; y: number }, b: { x: number; y: number }) {
  return `M${a.x} ${a.y} L${b.x} ${b.y}`;
}

function GateMark({
  x,
  y,
  live,
  hovered,
  reduce,
}: {
  x: number;
  y: number;
  live: boolean;
  hovered: boolean;
  reduce: boolean;
}) {
  const s = hovered ? 15 : 13;
  if (reduce) {
    return (
      <g>
        <rect
          x={x - s}
          y={y - s}
          width={s * 2}
          height={s * 2}
          rx="3"
          fill="#111"
          stroke={ACCENT}
          strokeWidth="1.5"
        />
        <circle cx={x} cy={y} r="2.4" fill={ACCENT} />
      </g>
    );
  }
  return (
    <motion.g
      variants={{
        hidden: { opacity: 0, scale: 0.7 },
        show: {
          opacity: 1,
          scale: 1,
          transition: { delay: 0.55, duration: 0.4, ease: "easeOut" },
        },
      }}
      style={{ transformOrigin: `${x}px ${y}px` }}
    >
      <motion.g
        animate={
          live
            ? {
                scale: hovered ? [1, 1.1, 1] : [1, 1.07, 1],
                opacity: [0.85, 1, 0.85],
              }
            : { scale: 1, opacity: 1 }
        }
        transition={
          live
            ? { duration: 2.2, repeat: Infinity, ease: "easeInOut", delay: 1 }
            : undefined
        }
        style={{ transformOrigin: `${x}px ${y}px` }}
      >
        <rect
          x={x - s - 4}
          y={y - s - 4}
          width={(s + 4) * 2}
          height={(s + 4) * 2}
          rx="4"
          fill={ACCENT}
          opacity={hovered ? 0.18 : 0.1}
        />
        <rect
          x={x - s}
          y={y - s}
          width={s * 2}
          height={s * 2}
          rx="3"
          fill="#111"
          stroke={ACCENT}
          strokeWidth={hovered ? 1.8 : 1.5}
        />
        <circle cx={x} cy={y} r="2.5" fill={ACCENT} />
      </motion.g>
      {/* outer ring breathe */}
      <motion.rect
        x={x - s - 6}
        y={y - s - 6}
        width={(s + 6) * 2}
        height={(s + 6) * 2}
        rx="5"
        fill="none"
        stroke={ACCENT}
        strokeWidth="1"
        style={{ transformOrigin: `${x}px ${y}px` }}
        animate={
          live
            ? { opacity: [0.5, 0.1, 0.5], scale: [1, 1.12, 1] }
            : { opacity: 0.35, scale: 1 }
        }
        transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut", delay: 1.1 }}
      />
    </motion.g>
  );
}

function GateScene({ hovered }: { hovered: boolean }) {
  const live = useDiagramLive();
  const reduce = useReduceMotionSafe();
  const gate = GATE_PATH[GATE_IDX];
  const signalDur = hovered ? 3.2 : 4.6;

  // keyframes: travel to gate → pause → continue dimmed → fade out
  const approach = GATE_PATH.slice(0, GATE_IDX + 1);
  const exit = GATE_PATH.slice(GATE_IDX);
  const cxKey = [
    ...approach.map((p) => p.x),
    gate.x, // hold
    ...exit.slice(1).map((p) => p.x),
  ];
  const cyKey = [
    ...approach.map((p) => p.y),
    gate.y,
    ...exit.slice(1).map((p) => p.y),
  ];
  // 4 approach + 1 hold + 3 exit = 8
  const tKey = [0, 0.12, 0.24, 0.38, 0.52, 0.66, 0.82, 1];
  const opKey = [
    0,
    1,
    1,
    1, // arrive gate
    1, // pause
    0.4,
    0.35,
    0, // exit muted
  ];

  if (reduce) {
    return (
      <g>
        <IsoGrid cy={36} />
        {GATE_PATH.slice(0, -1).map((a, i) => {
          const b = GATE_PATH[i + 1];
          const before = i < GATE_IDX;
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={before ? ACCENT : MUTED}
              strokeWidth={before ? 1.4 : 1.1}
              strokeLinecap="round"
              opacity={before ? 0.9 : 0.55}
            />
          );
        })}
        {GATE_PATH.map((p, i) =>
          i === GATE_IDX ? null : (
            <Puck key={i} x={p.x} y={p.y} accent={i < GATE_IDX} animateEnter={false} />
          )
        )}
        <GateMark x={gate.x} y={gate.y} live={false} hovered={false} reduce />
      </g>
    );
  }

  return (
    <SceneRoot>
      <motion.g
        variants={{
          hidden: { opacity: 0 },
          show: { opacity: 1, transition: { duration: 0.4 } },
        }}
      >
        <IsoGrid cy={36} />
      </motion.g>

      {/* edges draw along the path */}
      <motion.g variants={stagger(0.08, 0.1)}>
        {GATE_PATH.slice(0, -1).map((a, i) => {
          const b = GATE_PATH[i + 1];
          const before = i < GATE_IDX;
          return (
            <motion.path
              key={`ge-${i}`}
              variants={drawEdge}
              d={edgePath(a, b)}
              fill="none"
              stroke={before ? ACCENT : MUTED}
              strokeWidth={before ? 1.4 : 1.1}
              strokeLinecap="round"
              opacity={before ? 0.95 : 0.55}
            />
          );
        })}
      </motion.g>

      {/* post-gate edges: soft “approved” flash after signal pause */}
      <motion.g>
        {GATE_PATH.slice(GATE_IDX, -1).map((a, i) => {
          const b = GATE_PATH[GATE_IDX + i + 1];
          return (
            <motion.path
              key={`flash-${i}`}
              d={edgePath(a, b)}
              fill="none"
              stroke={ACCENT}
              strokeWidth="1.6"
              strokeLinecap="round"
              initial={{ opacity: 0 }}
              animate={
                live
                  ? { opacity: [0, 0, 0.7, 0.15, 0] }
                  : { opacity: 0 }
              }
              transition={{
                duration: signalDur,
                repeat: Infinity,
                ease: "easeInOut",
                times: [0, 0.5, 0.58, 0.85, 1],
                delay: 1.1,
              }}
            />
          );
        })}
      </motion.g>

      {/* nodes stagger along path (gate rendered separately) */}
      <motion.g variants={stagger(0.07, 0.18)}>
        {GATE_PATH.map((p, i) =>
          i === GATE_IDX ? null : (
            <Puck key={i} x={p.x} y={p.y} accent={i < GATE_IDX} />
          )
        )}
      </motion.g>

      <GateMark x={gate.x} y={gate.y} live={live} hovered={hovered} reduce={false} />

      {/* traveling signal → pause at gate → continue dimmed */}
      <motion.circle
        r={hovered ? 3.6 : 3.2}
        fill={ACCENT}
        stroke="#0a0a0a"
        strokeWidth="1"
        initial={{ opacity: 0, cx: GATE_PATH[0].x, cy: GATE_PATH[0].y }}
        animate={
          live
            ? { cx: cxKey, cy: cyKey, opacity: opKey }
            : { opacity: 0, cx: gate.x, cy: gate.y }
        }
        transition={{
          duration: signalDur,
          repeat: Infinity,
          ease: "linear",
          times: tKey,
          delay: 1.1,
        }}
      />
    </SceneRoot>
  );
}

export function PillarGate() {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      className="h-full w-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Frame>
        <GateScene hovered={hovered} />
      </Frame>
    </div>
  );
}

/** @deprecated alias — waves graphic removed */
export const PillarWaves = PillarGate;

/* ----------------------------- 3 · memory field --------------------------- */

const MEM = { cx: 196, cy: 40, w: 15.5, h: 7.75, ni: 13, nj: 8 };

function memPoint(i: number, j: number) {
  const { cx, cy, w, h, ni, nj } = MEM;
  const x = cx + (i - j) * w;
  const base = cy + (i + j) * h;
  const hill =
    Math.round(
      40 *
        Math.exp(
          -(((i - ni * 0.55) ** 2) / 12 + ((j - nj * 0.45) ** 2) / 5)
        ) *
        100
    ) / 100;
  return { x: Math.round(x * 100) / 100, y: Math.round((base - hill) * 100) / 100, hill };
}

function isTwinkler(i: number, j: number) {
  const seed = (i * 17 + j * 31) % 11;
  return seed === 0 || seed === 3 || seed === 7;
}

function MemoryScene({ hovered }: { hovered: boolean }) {
  const live = useDiagramLive();
  const reduce = useReduceMotionSafe();
  const dots = Array.from({ length: MEM.nj + 1 }, (_, j) =>
    Array.from({ length: MEM.ni + 1 }, (_, i) => ({ i, j, ...memPoint(i, j) }))
  ).flat();
  const grey = dots.filter((p) => p.hill <= 22);
  const hot = dots.filter((p) => p.hill > 22);
  const peak = memPoint(Math.round(MEM.ni * 0.55), Math.round(MEM.nj * 0.45));
  const base = (i: number, j: number) => ({
    x: MEM.cx + (i - j) * MEM.w,
    y: MEM.cy + (i + j) * MEM.h,
  });
  const c = [base(0, 0), base(MEM.ni, 0), base(MEM.ni, MEM.nj), base(0, MEM.nj)];
  const ringCx = peak.x;
  const ringCy = peak.y + 6;
  const rx = 36;
  const ry = 15;
  const twinkleDur = hovered ? 1.5 : IDLE;

  if (reduce) {
    return (
      <g>
        <IsoGrid cx={196} cy={40} w={15.5} h={7.75} n={13} />
        <path
          d={`M${c[0].x} ${c[0].y} L${c[1].x} ${c[1].y} L${c[2].x} ${c[2].y} L${c[3].x} ${c[3].y} Z`}
          fill="none"
          stroke={MUTED}
          strokeWidth="1"
          opacity="0.5"
        />
        {grey.map((p) => (
          <circle
            key={`g-${p.i}-${p.j}`}
            cx={p.x}
            cy={p.y}
            r={Math.round((1.15 + p.hill / 40) * 100) / 100}
            fill={p.hill > 8 ? CREAM : MUTED}
            opacity={Math.round((0.45 + p.hill / 60) * 100) / 100}
          />
        ))}
        <ellipse cx={ringCx} cy={ringCy} rx="28" ry="12" fill={ACCENT} opacity="0.12" />
        {hot.map((p) => (
          <circle key={`h-${p.i}-${p.j}`} cx={p.x} cy={p.y} r={2} fill={ACCENT} />
        ))}
        <ellipse
          cx={ringCx}
          cy={ringCy}
          rx={rx}
          ry={ry}
          fill="none"
          stroke={ACCENT}
          strokeWidth="1.2"
          opacity="0.75"
        />
      </g>
    );
  }

  return (
    <motion.g
      initial="hidden"
      whileInView="show"
      viewport={{ once: false, amount: 0.35 }}
      variants={{
        hidden: { opacity: 0, y: 10 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: ENTER, ease: "easeOut", when: "beforeChildren" },
        },
      }}
    >
      <motion.g
        variants={{
          hidden: { opacity: 0 },
          show: { opacity: 1, transition: { duration: 0.4 } },
        }}
      >
        <IsoGrid cx={196} cy={40} w={15.5} h={7.75} n={13} />
        <path
          d={`M${c[0].x} ${c[0].y} L${c[1].x} ${c[1].y} L${c[2].x} ${c[2].y} L${c[3].x} ${c[3].y} Z`}
          fill="none"
          stroke={MUTED}
          strokeWidth="1"
          opacity="0.5"
        />
      </motion.g>

      <motion.g variants={stagger(0.012, 0.06)}>
        {grey.map((p) => {
          const tone = p.hill > 8 ? CREAM : MUTED;
          const r = Math.round((1.15 + p.hill / 40) * 100) / 100;
          const baseOp = Math.round((0.45 + p.hill / 60) * 100) / 100;
          const twinkle = isTwinkler(p.i, p.j) && p.hill > 4;
          const delay = ((p.i * 3 + p.j * 5) % 9) * 0.2;
          return (
            <motion.g
              key={`g-${p.i}-${p.j}`}
              variants={{
                hidden: { opacity: 0, scale: 0.55 },
                show: {
                  opacity: 1,
                  scale: 1,
                  transition: { duration: 0.32, ease: "easeOut" },
                },
              }}
              style={{ transformOrigin: `${p.x}px ${p.y}px` }}
            >
              <motion.circle
                cx={p.x}
                cy={p.y}
                r={r}
                fill={tone}
                initial={false}
                animate={
                  live && twinkle
                    ? { opacity: [0.3, 0.95, 0.35, 0.85, 0.3] }
                    : { opacity: baseOp }
                }
                transition={
                  live && twinkle
                    ? {
                        duration: twinkleDur + (delay % 0.8),
                        delay,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }
                    : { duration: 0.2 }
                }
              />
            </motion.g>
          );
        })}
      </motion.g>

      <motion.g
        variants={{
          hidden: { opacity: 0, scale: 0.82 },
          show: {
            opacity: 1,
            scale: 1,
            transition: { delay: 0.3, duration: 0.45, ease: "easeOut" },
          },
        }}
        style={{ transformOrigin: `${ringCx}px ${ringCy}px` }}
      >
        <motion.g
          animate={
            live
              ? {
                  scale: hovered ? [1, 1.1, 1] : [1, 1.08, 1],
                  opacity: [0.82, 1, 0.82],
                }
              : { scale: 1, opacity: 1 }
          }
          transition={
            live
              ? { duration: IDLE, repeat: Infinity, ease: "easeInOut", delay: 0.85 }
              : undefined
          }
          style={{ transformOrigin: `${ringCx}px ${ringCy}px` }}
        >
          <ellipse
            cx={ringCx}
            cy={ringCy}
            rx="28"
            ry="12"
            fill={ACCENT}
            opacity={hovered ? 0.22 : 0.12}
          />
          {hot.map((p) => (
            <circle
              key={`h-${p.i}-${p.j}`}
              cx={p.x}
              cy={p.y}
              r={hovered ? 2.25 : 2}
              fill={ACCENT}
            />
          ))}
        </motion.g>
      </motion.g>

      <motion.ellipse
        cx={ringCx}
        cy={ringCy}
        rx={rx}
        ry={ry}
        fill="none"
        stroke={ACCENT}
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0, scale: 1 }}
        animate={
          live
            ? {
                pathLength: 1,
                scale: [1, 1.06, 1],
                opacity: [0.55, 1, 0.55],
                strokeWidth: hovered ? [1.45, 1.85, 1.45] : [1.15, 1.45, 1.15],
              }
            : { pathLength: 1, opacity: 0.75, scale: 1, strokeWidth: hovered ? 1.6 : 1.2 }
        }
        transition={
          live
            ? {
                pathLength: { duration: 0.8, ease: "easeInOut", delay: 0.35 },
                scale: { duration: IDLE, repeat: Infinity, ease: "easeInOut", delay: 1.1 },
                opacity: { duration: IDLE, repeat: Infinity, ease: "easeInOut", delay: 1.1 },
                strokeWidth: {
                  duration: IDLE,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: 1.1,
                },
              }
            : { pathLength: { duration: 0 }, opacity: { duration: 0.2 } }
        }
        style={{ transformOrigin: `${ringCx}px ${ringCy}px` }}
      />
    </motion.g>
  );
}

export function PillarMemory() {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      className="h-full w-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Frame>
        <MemoryScene hovered={hovered} />
      </Frame>
    </div>
  );
}
