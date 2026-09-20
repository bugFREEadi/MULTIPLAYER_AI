"use client";

import { motion } from "framer-motion";
import { Diagram, draw, settle, stagger, useDiagramLive } from "./motion-kit";

/**
 * Pillar card isometrics. Each is a 400×220 SVG on #0a0a0a, drawn on a 2:1
 * isometric grid (w=20, h=10). Enter animations are variant-driven so the
 * parent <Diagram> orchestrates them; idle loops run only while live.
 */

const CREAM = "#f5f3ee";
const MUTED = "#a8a59e";
const GRID = "#242424";
const ACCENT = "#E85D33";

/* ---------------------------- shared: iso grid ---------------------------- */

function IsoGrid({ cx = 200, cy = 24, w = 20, h = 10, n = 12 }) {
  const lines: string[] = [];
  for (let k = 0; k <= n; k++) {
    // lines parallel to the i axis (constant j) and j axis (constant i)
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
  return (
    <Diagram className="h-full w-full" parallax={4} amount={0.35}>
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

/* --------------------------- 1 · co-pilot network ------------------------- */

type Node = { x: number; y: number; hub?: boolean };

const NET_NODES: Node[] = [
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

/** Isometric "puck": top ellipse + short side wall gives the node depth. */
function Puck({ x, y, hub = false }: Node) {
  const rx = hub ? 13 : 9;
  const ry = rx / 2;
  const depth = hub ? 6 : 4;
  const stroke = hub ? ACCENT : CREAM;
  return (
    <motion.g variants={settle} style={{ transformOrigin: `${x}px ${y}px` }}>
      {/* wall */}
      <path
        d={`M${x - rx} ${y} v${depth} A${rx} ${ry} 0 0 0 ${x + rx} ${y + depth} v${-depth}`}
        fill="#0a0a0a"
        stroke={MUTED}
        strokeWidth="1"
        opacity="0.7"
      />
      {/* top */}
      <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#111" stroke={stroke} strokeWidth={hub ? 1.6 : 1.2} />
      <circle cx={x} cy={y} r={hub ? 2.6 : 1.8} fill={stroke} />
    </motion.g>
  );
}

function NetworkScene() {
  const live = useDiagramLive();
  const hub = NET_NODES[0];
  // the avatar dot shuttles hub ↔ node 2 (the accent link)
  const to = NET_NODES[2];
  return (
    <>
      <IsoGrid />
      <motion.g variants={stagger(0.07)}>
        {NET_EDGES.map(([a, b], i) => {
          const accent = i === 1;
          return (
            <motion.line
              key={i}
              variants={draw}
              x1={NET_NODES[a].x}
              y1={NET_NODES[a].y}
              x2={NET_NODES[b].x}
              y2={NET_NODES[b].y}
              stroke={accent ? ACCENT : MUTED}
              strokeWidth={accent ? 1.6 : 1}
              strokeLinecap="round"
              opacity={accent ? 1 : 0.8}
            />
          );
        })}
        {/* accent link pulse */}
        <motion.line
          x1={hub.x}
          y1={hub.y}
          x2={to.x}
          y2={to.y}
          stroke={ACCENT}
          strokeWidth="3"
          strokeLinecap="round"
          initial={{ opacity: 0 }}
          animate={live ? { opacity: [0, 0.35, 0] } : { opacity: 0 }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
        />
        {NET_NODES.map((n, i) => (
          <Puck key={i} {...n} />
        ))}
        {/* hub halo */}
        <motion.ellipse
          cx={hub.x}
          cy={hub.y}
          rx={13}
          ry={6.5}
          fill="none"
          stroke={ACCENT}
          strokeWidth="1"
          style={{ transformOrigin: `${hub.x}px ${hub.y}px` }}
          initial={{ opacity: 0, scale: 1 }}
          animate={live ? { opacity: [0.7, 0, 0.7], scale: [1, 1.9, 1] } : { opacity: 0 }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeOut", times: [0, 0.7, 1] }}
        />
        {/* travelling avatar */}
        <motion.circle
          r="3"
          fill={CREAM}
          stroke="#0a0a0a"
          strokeWidth="1"
          initial={{ cx: hub.x, cy: hub.y, opacity: 0 }}
          animate={
            live
              ? { cx: [hub.x, to.x, to.x, hub.x], cy: [hub.y, to.y, to.y, hub.y], opacity: [0, 1, 1, 0] }
              : { opacity: 0 }
          }
          transition={{ duration: 6.4, repeat: Infinity, ease: "easeInOut", times: [0, 0.4, 0.55, 1] }}
        />
      </motion.g>
    </>
  );
}

export function PillarNetwork() {
  return (
    <Frame>
      <NetworkScene />
    </Frame>
  );
}

/* ---------------------------- 2 · checkpoint waves ------------------------ */

function ribbon(layer: number) {
  // 5 ribbons receding upward; each is a gentle sine in iso perspective
  const y0 = 152 - layer * 22;
  const x0 = 34 + layer * 12;
  const pts: string[] = [];
  for (let i = 0; i <= 24; i++) {
    const x = x0 + i * 13.5;
    const y = y0 - Math.sin(i * 0.42 + layer * 0.9) * 13 - i * 0.35;
    pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(" ");
}

function WavesScene() {
  const live = useDiagramLive();
  const ACTIVE = 2;
  const d = ribbon(ACTIVE);
  // checkpoint bracket sits over the active ribbon around x≈186..226
  const bx = 186;
  const by = 152 - ACTIVE * 22 - 26;
  return (
    <>
      <IsoGrid cy={40} />
      <motion.g variants={stagger(0.1)}>
        {[0, 1, 2, 3, 4].map((k) => {
          const active = k === ACTIVE;
          const depthOpacity = 0.28 + k * 0.16;
          return (
            <motion.g
              key={k}
              animate={live ? { x: [0, k % 2 ? -5 : 5, 0] } : { x: 0 }}
              transition={{ duration: 7 + k * 0.9, repeat: Infinity, ease: "easeInOut" }}
            >
              <motion.path
                variants={draw}
                d={ribbon(k)}
                fill="none"
                stroke={active ? ACCENT : CREAM}
                strokeWidth={active ? 1.6 : 1.05}
                opacity={active ? 1 : depthOpacity}
                strokeLinecap="round"
              />
              {active && (
                /* scan dash along the active ribbon */
                <motion.path
                  d={d}
                  fill="none"
                  stroke="#ffb08a"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  initial={{ pathLength: 0.08, pathOffset: 0, opacity: 0 }}
                  animate={
                    live
                      ? { pathOffset: [0, 0.92], opacity: [0, 0.95, 0.95, 0] }
                      : { opacity: 0 }
                  }
                  transition={{ duration: 5.2, repeat: Infinity, ease: "linear", times: [0, 0.08, 0.9, 1] }}
                />
              )}
            </motion.g>
          );
        })}
        {/* checkpoint bracket — breathes */}
        <motion.g
          variants={settle}
          style={{ transformOrigin: `${bx + 20}px ${by + 26}px` }}
          animate={live ? { scale: [1, 1.04, 1] } : { scale: 1 }}
          transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
        >
          <path
            d={`M${bx} ${by + 10} v-10 h10 M${bx + 40} ${by} h10 v10 M${bx} ${by + 42} v10 h10 M${bx + 50} ${by + 42} v10 h-10`}
            fill="none"
            stroke={ACCENT}
            strokeWidth="1.6"
            strokeLinecap="square"
          />
          <rect x={bx} y={by} width="50" height="52" fill={ACCENT} opacity="0.06" />
        </motion.g>
      </motion.g>
    </>
  );
}

export function PillarWaves() {
  return (
    <Frame>
      <WavesScene />
    </Frame>
  );
}

/* ----------------------------- 3 · memory field --------------------------- */

const MEM = { cx: 196, cy: 40, w: 15.5, h: 7.75, ni: 13, nj: 8 };

function memPoint(i: number, j: number) {
  const { cx, cy, w, h, ni, nj } = MEM;
  const x = cx + (i - j) * w;
  const base = cy + (i + j) * h;
  // round: Math.exp can differ in the last ulp between server and client → hydration noise
  const hill = Math.round(40 * Math.exp(-(((i - ni * 0.55) ** 2) / 12 + ((j - nj * 0.45) ** 2) / 5)) * 100) / 100;
  return { x: Math.round(x * 100) / 100, y: Math.round((base - hill) * 100) / 100, hill };
}

function MemoryScene() {
  const live = useDiagramLive();
  const rows = Array.from({ length: MEM.nj + 1 }, (_, j) =>
    Array.from({ length: MEM.ni + 1 }, (_, i) => ({ i, j, ...memPoint(i, j) }))
  );
  const corners = [memPoint(0, 0), memPoint(MEM.ni, 0), memPoint(MEM.ni, MEM.nj), memPoint(0, MEM.nj)];
  const base = (i: number, j: number) => ({
    x: MEM.cx + (i - j) * MEM.w,
    y: MEM.cy + (i + j) * MEM.h,
  });
  const c = [base(0, 0), base(MEM.ni, 0), base(MEM.ni, MEM.nj), base(0, MEM.nj)];
  void corners;
  return (
    <>
      <IsoGrid cx={196} cy={40} w={15.5} h={7.75} n={13} />
      {/* base plane */}
      <path
        d={`M${c[0].x} ${c[0].y} L${c[1].x} ${c[1].y} L${c[2].x} ${c[2].y} L${c[3].x} ${c[3].y} Z`}
        fill="none"
        stroke={MUTED}
        strokeWidth="1"
        opacity="0.5"
      />
      {/* rows rise back → front */}
      <motion.g variants={stagger(0.06)}>
        {rows.map((row, j) => (
          <motion.g
            key={j}
            variants={{
              hidden: { opacity: 0, y: 10 },
              show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: "easeOut" } },
            }}
          >
            {row.map((p) => {
              const hot = p.hill > 22;
              const tone = hot ? ACCENT : p.hill > 8 ? CREAM : MUTED;
              const r = hot ? 1.9 : Math.round((1.15 + p.hill / 40) * 100) / 100;
              return hot ? (
                <motion.circle
                  key={p.i}
                  cx={p.x}
                  cy={p.y}
                  r={r}
                  fill={tone}
                  animate={live ? { opacity: [0.45, 1, 0.45] } : { opacity: 1 }}
                  transition={{
                    duration: 2.4 + ((p.i * 7 + p.j * 3) % 5) * 0.35,
                    delay: ((p.i * 3 + p.j * 5) % 7) * 0.22,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
              ) : (
                <circle key={p.i} cx={p.x} cy={p.y} r={r} fill={tone} opacity={Math.round((0.45 + p.hill / 60) * 100) / 100} />
              );
            })}
          </motion.g>
        ))}
      </motion.g>
      {/* hill contour ring — slow pulse */}
      <motion.ellipse
        cx={memPoint(MEM.ni * 0.55, MEM.nj * 0.45).x}
        cy={memPoint(MEM.ni * 0.55, MEM.nj * 0.45).y + 6}
        rx="34"
        ry="14"
        fill="none"
        stroke={ACCENT}
        strokeWidth="0.9"
        initial={{ opacity: 0 }}
        animate={live ? { opacity: [0.15, 0.5, 0.15] } : { opacity: 0.25 }}
        transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
      />
    </>
  );
}

export function PillarMemory() {
  return (
    <Frame>
      <MemoryScene />
    </Frame>
  );
}
