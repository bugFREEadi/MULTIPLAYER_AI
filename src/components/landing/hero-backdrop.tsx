"use client";

import { useInView } from "framer-motion";
import { useReduceMotionSafe } from "./motion-kit";
import { useRef } from "react";
import { ProceduralSquareParticles } from "./dissolve-edge";

/** Dark data-center corridor — reads as infrastructure, not lifestyle. */
const PHOTO_SRC =
  "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=2400&q=80";

/**
 * Atmosphere layer: soft accent-coloured motes drifting at three depths, plus
 * slow ambient light blooms. Positions are deterministic (no per-instance
 * randomness); each element animates transform + opacity only.
 *   depth 0 = far  (large, faint, slowest)   depth 2 = near (small, brighter, quickest)
 */
const MOTES: {
  x: number; // % of width
  y: number; // % of height
  size: number; // px
  depth: 0 | 1 | 2;
  path: "a" | "b" | "c";
  dur: number; // s
  delay: number; // s (negative = start mid-cycle)
  warm?: boolean; // warm-white instead of orange
}[] = [
  { x: 8, y: 30, size: 260, depth: 0, path: "a", dur: 52, delay: -12 },
  { x: 78, y: 22, size: 300, depth: 0, path: "c", dur: 58, delay: -30, warm: true },
  { x: 46, y: 70, size: 220, depth: 0, path: "b", dur: 48, delay: -5 },
  { x: 18, y: 62, size: 120, depth: 1, path: "b", dur: 38, delay: -20, warm: true },
  { x: 64, y: 48, size: 140, depth: 1, path: "a", dur: 42, delay: -8 },
  { x: 90, y: 66, size: 110, depth: 1, path: "c", dur: 36, delay: -26 },
  { x: 32, y: 18, size: 100, depth: 1, path: "c", dur: 40, delay: -33 },
  { x: 12, y: 78, size: 46, depth: 2, path: "a", dur: 26, delay: -3 },
  { x: 56, y: 36, size: 38, depth: 2, path: "b", dur: 24, delay: -14, warm: true },
  { x: 84, y: 40, size: 52, depth: 2, path: "c", dur: 28, delay: -9 },
  { x: 40, y: 84, size: 42, depth: 2, path: "a", dur: 22, delay: -18 },
  { x: 70, y: 80, size: 34, depth: 2, path: "b", dur: 30, delay: -22, warm: true },
];

const BLOOMS: { x: number; y: number; w: number; h: number; dur: number; delay: number }[] = [
  { x: 14, y: 30, w: 720, h: 520, dur: 17, delay: -4 },
  { x: 84, y: 34, w: 640, h: 560, dur: 21, delay: -13 },
  { x: 50, y: 88, w: 900, h: 420, dur: 15, delay: -9 },
];

function HeroAtmosphere({ live }: { live: boolean }) {
  return (
    <div
      className={`hero-atmo absolute inset-0 ${live ? "is-live" : ""}`}
      aria-hidden
    >
      {BLOOMS.map((b, i) => (
        <span
          key={`b${i}`}
          className="hero-bloom"
          style={{
            left: `${b.x}%`,
            top: `${b.y}%`,
            width: b.w,
            height: b.h,
            animationDuration: `${b.dur}s`,
            animationDelay: `${b.delay}s`,
          }}
        />
      ))}
      {MOTES.map((m, i) => (
        <span
          key={`m${i}`}
          className={`hero-mote hero-mote-d${m.depth} hero-mote-${m.path} ${
            m.warm ? "hero-mote-warm" : ""
          }`}
          style={{
            left: `${m.x}%`,
            top: `${m.y}%`,
            width: m.size,
            height: m.size,
            animationDuration: `${m.dur}s, ${Math.round(m.dur * 0.37)}s`,
            animationDelay: `${m.delay}s, ${m.delay * 0.6}s`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Dark atmospheric photo, graded into the palette, with a very slow Ken Burns
 * drift (scale 1 → 1.08 + slight pan over 38s, alternating so the loop is
 * seamless) and an independent atmosphere layer (drifting motes + light
 * blooms) above it. Everything is transform/opacity-only, paused while the
 * hero is offscreen, and static under prefers-reduced-motion. The grade,
 * contrast fade and dissolve edge sit above and never animate.
 */
export function HeroBackdrop() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.05 });
  const reduce = useReduceMotionSafe();
  const live = inView && !reduce;
  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-[#0b0b0b]" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={PHOTO_SRC}
        alt=""
        loading="eager"
        fetchPriority="high"
        className={`hero-photo absolute inset-0 h-full w-full object-cover object-center opacity-[0.42] saturate-[0.35] ${
          live ? "is-live" : ""
        }`}
      />
      {/* edge darkening + orange grade; no hard shapes */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,11,11,0.55)_0%,rgba(11,11,11,0.25)_40%,rgba(11,11,11,0.75)_78%,#0b0b0b_100%)]" />
      {/* hidden via CSS under prefers-reduced-motion; always in markup for SSR parity */}
      <HeroAtmosphere live={live} />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_50%_100%,rgba(232,93,51,0.16),transparent_70%)] mix-blend-screen" />
      {/* seamless contrast behind copy — pure gradient, no box */}
      <div className="absolute inset-x-0 top-[6%] h-[52%] bg-[radial-gradient(ellipse_48%_60%_at_50%_45%,rgba(11,11,11,0.78),rgba(11,11,11,0.35)_55%,transparent_78%)]" />
    </div>
  );
}

/**
 * Bottom edge of the dark hero dissolving into the cream page — the card
 * effect, flipped. Place immediately after the hero section.
 */
export function HeroDissolveEdge({ height = 88 }: { height?: number }) {
  const tuck = 2;
  return (
    <div
      aria-hidden
      className="pointer-events-none relative w-full"
      style={{ height: height - tuck, transform: "scaleY(-1)" }}
    >
      <div className="absolute inset-x-0 bottom-0 h-0">
        <ProceduralSquareParticles height={height} tuck={tuck} />
      </div>
    </div>
  );
}
