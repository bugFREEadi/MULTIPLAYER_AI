"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

/**
 * Deterministic [0,1) for a lattice cell. Same (col, row) → same value on every
 * card, so density/distribution never drifts between instances.
 */
function cellUnit(col: number, row: number): number {
  let n = Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n >>> 0) / 4294967296;
}

type Particle = {
  /** Exact lattice coordinates (integers) — particles stay on the grid */
  x: number;
  y: number;
  alpha: number;
  /** 0 = card join, 1 = top of this column's silhouette */
  t: number;
  sparse: boolean;
};

/** Zone sizes (rows from the card join upward). Top zone takes the remainder. */
const SOLID_ROWS = 3;
const MID_ROWS = 3;

/** Smoothed per-column noise → horizontal clusters of 2–3 in the top zone. */
function smoothCol(col: number, salt: number): number {
  return (
    (cellUnit(col - 1, salt) + 2 * cellUnit(col, salt) + cellUnit(col + 1, salt)) /
    4
  );
}

/**
 * Zone 2 keep rate. Randomness enters from the left/right edges inward:
 * edgeT = 0 at the outer columns, 1 at the horizontal center.
 */
function midKeep(rowInZone: number, edgeT: number): number {
  const k = MID_ROWS > 1 ? rowInZone / (MID_ROWS - 1) : 0;
  const centerKeep = lerp(0.99, 0.88, k);
  // Gentler ramp out of the solid base: 0.8 → 0.57 → 0.34 at the outer edge
  const edgeKeep = lerp(0.8, 0.34, k);
  return lerp(edgeKeep, centerKeep, Math.pow(edgeT, 0.5));
}

/**
 * Zone 3 keep rate — its own scatter, independent of the rows below:
 * - per-column random reach (how high this column's cluster goes)
 * - clustered horizontally via smoothed column noise
 * - a few lone floaters above a column's reach
 */
function topKeep(col: number, rowInZone: number, span: number): number {
  const k = span > 1 ? rowInZone / (span - 1) : 0;
  const base = lerp(0.5, 0.1, k);
  // Wider reach spread: ~15% of columns tower to the very top
  const reach = cellUnit(col, 17);
  const reachRows =
    reach > 0.85
      ? span
      : Math.max(1, Math.floor(span * (0.25 + 0.9 * reach)));
  // High-contrast clusters: dense clumps separated by near-empty stretches
  const cluster = Math.pow(smoothCol(col, 7), 2.2);
  if (rowInZone >= reachRows) {
    // Lone floaters above a column's reach — likelier just above, rarer far above
    return rowInZone - reachRows === 0 ? 0.16 : 0.07;
  }
  return base * (0.2 + 2.0 * cluster);
}

/**
 * Shared three-zone lattice dissolve (identical on every card of the same width):
 *   1. SOLID  rows 0..2      — perfect grid, no randomness
 *   2. MID    rows 3..5      — gaps grow from the side edges inward
 *   3. TOP    rows 6..end    — independent sparse scatter, clusters + floaters
 * Shade/fade mapping (tField) is unchanged.
 */
function buildLattice(
  width: number,
  height: number,
  tuck: number,
  cell: number,
  gap: number
): Particle[] {
  const out: Particle[] = [];
  const pitch = cell + gap;
  const cardEdge = height - tuck;
  const hairline = gap;

  const cols = Math.max(1, Math.ceil(width / pitch));
  const rows = Math.max(1, Math.floor((cardEdge - hairline) / pitch));
  const originY = cardEdge - hairline - cell;

  const midStart = SOLID_ROWS;
  const topStart = SOLID_ROWS + MID_ROWS;
  const topSpan = Math.max(1, rows - topStart);
  const center = (cols - 1) / 2;

  for (let col = 0; col < cols; col++) {
    const x = col * pitch;
    if (x >= width) break;

    // 0 at outer columns → 1 at the horizontal center
    const edgeT = center > 0 ? 1 - Math.abs(col - center) / center : 1;

    out.push({ x, y: cardEdge + gap, alpha: 1, t: 0, sparse: false });

    for (let row = 0; row < rows; row++) {
      const y = originY - row * pitch;
      if (y + cell <= 0) break;

      const tField = rows > 1 ? row / (rows - 1) : 0;

      let keep = 1;
      if (row >= topStart) {
        keep = topKeep(col, row - topStart, topSpan);
      } else if (row >= midStart) {
        keep = midKeep(row - midStart, edgeT);
      } else if (row === SOLID_ROWS - 1) {
        // Top solid row: only the outermost few columns may open a gap,
        // so the solid→mid boundary doesn't read as a hard step
        keep = lerp(0.9, 1, Math.pow(edgeT, 0.35));
      }
      // Zone 1 stays solid; zones 2/3 roll against zone-salted hashes so the
      // top pattern doesn't echo the mid pattern.
      if (keep < 1 && cellUnit(col, row + (row >= topStart ? 500 : 0)) > keep) {
        continue;
      }

      out.push({
        x,
        y,
        alpha: 1,
        t: tField,
        sparse: tField > 0.55,
      });
    }
  }

  return out;
}

export type ParticleEdge = "top" | "bottom";

/**
 * Shared square-particle dissolve. Identical density/distribution for every
 * card of the same width — single fixed lattice mask, not per-instance RNG.
 *
 * - `edge="top"` (default): flush to the dark panel's **top**, dissolving upward
 *   into cream (homepage dark cards / wells).
 * - `edge="bottom"`: flush to the dark panel's **bottom**, dissolving downward
 *   into cream (marketing page headers). Same lattice — Y is mirrored only.
 *
 * Prefer `ParticleCrown` for correct attachment + layout padding.
 */
export function ProceduralSquareParticles({
  height = 88,
  tuck = 2,
  className = "",
  cell = 5,
  gap = 3,
  edge = "top",
}: {
  /** @deprecated Ignored — lattice is a shared fixed mask across all cards. */
  seed?: number;
  height?: number;
  tuck?: number;
  className?: string;
  cell?: number;
  gap?: number;
  /** Placement + dissolve direction. Default `"top"` keeps homepage cards unchanged. */
  edge?: ParticleEdge;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const rafRef = useRef(0);
  const particlesRef = useRef<Particle[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = height;
    let visible = true;

    const draw = (time: number) => {
      ctx.clearRect(0, 0, w, h);

      for (const p of particlesRef.current) {
        let a = p.alpha;
        if (!reduce && p.sparse) {
          a *= 0.84 + 0.16 * Math.sin(time * 0.0017 + p.x * 0.05 + p.y * 0.03);
        }
        // #000000 → #B0B0B0 by height
        const shade = Math.round(lerp(0, 0xb0, p.t));
        const alpha = clamp(a * lerp(1, 0.75, p.t), 0.3, 1);
        ctx.fillStyle = `rgba(${shade},${shade},${shade},${alpha})`;
        ctx.fillRect(p.x, p.y, cell, cell);
      }
    };

    const rebuild = () => {
      const rect = wrap.getBoundingClientRect();
      w = Math.max(1, Math.floor(rect.width));
      h = height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const lattice = buildLattice(w, h, tuck, cell, gap);
      // Mirror so dense zone stays flush to the dark surface when dissolving down.
      if (edge === "bottom") {
        for (const p of lattice) {
          p.y = h - cell - p.y;
        }
      }
      particlesRef.current = lattice;
      draw(0);
    };

    const tick = (time: number) => {
      rafRef.current = requestAnimationFrame(tick);
      if (!visible || reduce) return;
      draw(time);
    };

    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
      },
      { threshold: 0.05 }
    );
    io.observe(wrap);
    const ro = new ResizeObserver(() => rebuild());
    ro.observe(wrap);
    rebuild();
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      io.disconnect();
    };
  }, [cell, edge, gap, height, reduce, tuck]);

  const positionStyle =
    edge === "bottom"
      ? { height, top: `calc(100% - ${tuck}px)` as const }
      : { height, top: `-${height - tuck}px` as const };

  return (
    <div
      ref={wrapRef}
      aria-hidden
      className={`pointer-events-none absolute inset-x-0 z-0 w-full ${className}`}
      style={positionStyle}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

export function ParticleCrown({
  children,
  height = 88,
  tuck = 2,
  className = "",
  edge = "top",
}: {
  /** @deprecated Ignored — lattice is a shared fixed mask across all cards. */
  seed?: number;
  children: ReactNode;
  height?: number;
  tuck?: number;
  className?: string;
  /** `"top"` = homepage cards; `"bottom"` = marketing headers dissolving into cream. */
  edge?: ParticleEdge;
}) {
  const pad = height - tuck;
  return (
    <div
      className={`relative overflow-visible ${className}`}
      style={
        edge === "bottom"
          ? { paddingBottom: pad }
          : { paddingTop: pad }
      }
    >
      <div className="relative w-full">
        {edge === "bottom" ? (
          <>
            <div className="relative z-10 w-full">{children}</div>
            <ProceduralSquareParticles
              height={height}
              tuck={tuck}
              edge="bottom"
            />
          </>
        ) : (
          <>
            <ProceduralSquareParticles height={height} tuck={tuck} edge="top" />
            <div className="relative z-10 w-full">{children}</div>
          </>
        )}
      </div>
    </div>
  );
}

/** @deprecated use ProceduralSquareParticles */
export { ProceduralSquareParticles as DissolveEdge };
