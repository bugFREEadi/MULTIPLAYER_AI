"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

const stroke = {
  cream: "#141414",
  creamMuted: "#8A8780",
  dark: "#F5F3EE",
  darkMuted: "#A8A59E",
  accent: "#E85D33",
};

function FloatWrap({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      animate={reduce ? undefined : { y: [0, -7, 0] }}
      transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
    >
      {children}
    </motion.div>
  );
}

/** Hero: isometric shared session board + avatar tokens */
export function IsoSessionBoard({
  onDark = false,
  className = "",
}: {
  onDark?: boolean;
  className?: string;
}) {
  const line = onDark ? stroke.dark : stroke.cream;
  const muted = onDark ? stroke.darkMuted : stroke.creamMuted;
  return (
    <FloatWrap className={className}>
      <svg viewBox="0 0 280 200" className="h-auto w-full" aria-hidden>
        {/* isometric board */}
        <path
          d="M40 110 L140 60 L240 110 L140 160 Z"
          fill="none"
          stroke={line}
          strokeWidth="1.75"
        />
        <path
          d="M40 110 L40 130 L140 180 L140 160"
          fill="none"
          stroke={muted}
          strokeWidth="1.5"
        />
        <path
          d="M240 110 L240 130 L140 180 L140 160"
          fill="none"
          stroke={muted}
          strokeWidth="1.5"
        />
        {/* inner panels */}
        <path
          d="M70 112 L140 78 L210 112 L140 146 Z"
          fill="none"
          stroke={muted}
          strokeWidth="1.25"
          strokeDasharray="3 3"
        />
        {/* connection lines */}
        <path
          d="M95 105 L140 95 L185 105"
          fill="none"
          stroke={stroke.accent}
          strokeWidth="1.75"
        />
        {/* avatar tokens */}
        <circle cx="95" cy="105" r="10" fill="none" stroke={stroke.accent} strokeWidth="1.75" />
        <circle cx="140" cy="95" r="10" fill="none" stroke={line} strokeWidth="1.75" />
        <circle cx="185" cy="105" r="10" fill="none" stroke={line} strokeWidth="1.75" />
        <circle cx="95" cy="105" r="3.5" fill={stroke.accent} />
        <circle cx="140" cy="95" r="3.5" fill={line} />
        <circle cx="185" cy="105" r="3.5" fill={muted} />
      </svg>
    </FloatWrap>
  );
}

/** Co-pilot: 3 linked isometric nodes */
export function IsoNodes({ className = "" }: { className?: string }) {
  return (
    <FloatWrap className={className}>
      <svg viewBox="0 0 160 100" className="h-full w-full" aria-hidden>
        <path
          d="M30 55 L80 30 L130 55"
          fill="none"
          stroke="#A8A59E"
          strokeWidth="1.75"
        />
        <path d="M80 30 L80 70" fill="none" stroke="#E85D33" strokeWidth="1.75" />
        {[
          [30, 55],
          [80, 30],
          [130, 55],
          [80, 70],
        ].map(([x, y], i) => (
          <g key={i}>
            <path
              d={`M${x} ${y - 8} l12 6 l-12 6 l-12 -6 z`}
              fill="none"
              stroke={i === 1 ? "#E85D33" : "#F5F3EE"}
              strokeWidth="1.5"
            />
          </g>
        ))}
      </svg>
    </FloatWrap>
  );
}

/** Checkpoints: isometric pause gate — one path blocked */
export function IsoShield({ className = "" }: { className?: string }) {
  return (
    <FloatWrap className={className}>
      <svg viewBox="0 0 160 100" className="h-full w-full" aria-hidden>
        {/* path in */}
        <path
          d="M18 72 H58"
          fill="none"
          stroke="#A8A59E"
          strokeWidth="1.75"
        />
        {/* gate posts */}
        <path
          d="M58 38 L58 82"
          fill="none"
          stroke="#F5F3EE"
          strokeWidth="2"
        />
        <path
          d="M92 38 L92 82"
          fill="none"
          stroke="#F5F3EE"
          strokeWidth="2"
        />
        {/* barrier bar */}
        <path
          d="M58 48 H92"
          fill="none"
          stroke="#E85D33"
          strokeWidth="2.25"
        />
        <path
          d="M58 58 H92"
          fill="none"
          stroke="#E85D33"
          strokeWidth="2.25"
          opacity="0.7"
        />
        {/* blocked branch vs open branch */}
        <path
          d="M92 72 H118"
          fill="none"
          stroke="#A8A59E"
          strokeWidth="1.5"
          strokeDasharray="3 3"
        />
        <path
          d="M92 52 C110 52 118 28 140 28"
          fill="none"
          stroke="#F5F3EE"
          strokeWidth="1.75"
        />
        <circle cx="18" cy="72" r="3.5" fill="#A8A59E" />
        <circle cx="140" cy="28" r="4" fill="#E85D33" />
        {/* pause mark */}
        <path d="M70 40 V66 M80 40 V66" fill="none" stroke="#E85D33" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    </FloatWrap>
  );
}

/** Memory: stacked isometric planes */
export function IsoStack({ className = "" }: { className?: string }) {
  return (
    <FloatWrap className={className}>
      <svg viewBox="0 0 160 100" className="h-full w-full" aria-hidden>
        {[0, 1, 2].map((i) => {
          const y = 28 + i * 18;
          const op = 1 - i * 0.15;
          return (
            <path
              key={i}
              d={`M40 ${y} L80 ${y - 14} L120 ${y} L80 ${y + 14} Z`}
              fill="none"
              stroke={i === 0 ? "#E85D33" : "#F5F3EE"}
              strokeWidth="1.6"
              opacity={op}
            />
          );
        })}
        <circle cx="80" cy="28" r="3" fill="#E85D33" />
      </svg>
    </FloatWrap>
  );
}

/** Git-style isometric fork */
export function IsoFork({
  onDark = true,
  className = "",
}: {
  onDark?: boolean;
  className?: string;
}) {
  const line = onDark ? "#F5F3EE" : "#141414";
  const muted = onDark ? "#A8A59E" : "#8A8780";
  return (
    <FloatWrap className={className}>
      <svg viewBox="0 0 200 120" className="h-auto w-full" aria-hidden>
        <path d="M30 60 H90" fill="none" stroke={line} strokeWidth="2" />
        <path
          d="M90 60 C110 60 118 35 140 35 H175"
          fill="none"
          stroke={muted}
          strokeWidth="1.75"
        />
        <path
          d="M90 60 C110 60 118 85 140 85 H175"
          fill="none"
          stroke={stroke.accent}
          strokeWidth="1.75"
        />
        <circle cx="30" cy="60" r="5" fill="none" stroke={line} strokeWidth="1.75" />
        <circle cx="90" cy="60" r="5" fill="none" stroke={line} strokeWidth="1.75" />
        <circle cx="175" cy="35" r="5" fill="none" stroke={muted} strokeWidth="1.75" />
        <circle cx="175" cy="85" r="5" fill={stroke.accent} stroke={stroke.accent} />
      </svg>
    </FloatWrap>
  );
}

/** Security: isometric lock + slabs */
export function IsoLock({ className = "" }: { className?: string }) {
  return (
    <FloatWrap className={className}>
      <svg viewBox="0 0 160 110" className="h-auto w-full" aria-hidden>
        <path
          d="M45 70 L80 52 L115 70 L80 88 Z"
          fill="none"
          stroke="#141414"
          strokeWidth="1.75"
        />
        <path
          d="M45 70 L45 85 L80 103 L80 88"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.5"
        />
        <path
          d="M115 70 L115 85 L80 103 L80 88"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.5"
        />
        <path
          d="M68 48 C68 38 92 38 92 48 L92 58 L68 58 Z"
          fill="none"
          stroke="#E85D33"
          strokeWidth="1.75"
        />
        <circle cx="80" cy="72" r="4" fill="#E85D33" />
        <path
          d="M20 28 L40 18 L60 28 L40 38 Z"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.25"
        />
        <path
          d="M100 24 L120 14 L140 24 L120 34 Z"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.25"
        />
      </svg>
    </FloatWrap>
  );
}

/** Philosophy: shared control + wait + memory — reliable SVG (no R3F) */
export function IsoPhilosophy({ className = "" }: { className?: string }) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-[var(--border-dark)] bg-[var(--surface-dark)] ${className}`}
    >
      <svg viewBox="0 0 360 280" className="h-auto w-full" aria-hidden>
        <rect width="360" height="280" fill="#111111" />
        {/* memory stack */}
        <path
          d="M70 170 L140 130 L210 170 L140 210 Z"
          fill="none"
          stroke="#F5F3EE"
          strokeWidth="1.5"
        />
        <path
          d="M80 155 L150 115 L220 155 L150 195 Z"
          fill="none"
          stroke="#A8A59E"
          strokeWidth="1.35"
        />
        <path
          d="M90 140 L160 100 L230 140 L160 180 Z"
          fill="none"
          stroke="#E85D33"
          strokeWidth="1.75"
        />
        {/* shared control nodes */}
        <circle cx="250" cy="90" r="10" fill="none" stroke="#F5F3EE" strokeWidth="1.6" />
        <circle cx="300" cy="120" r="10" fill="none" stroke="#A8A59E" strokeWidth="1.6" />
        <circle cx="270" cy="155" r="10" fill="none" stroke="#E85D33" strokeWidth="1.75" />
        <path
          d="M250 100 L265 145 M290 125 L278 147"
          fill="none"
          stroke="#A8A59E"
          strokeWidth="1.4"
        />
        {/* wait / pause gate */}
        <path d="M40 70 H90" fill="none" stroke="#A8A59E" strokeWidth="1.5" />
        <path d="M90 55 V85" fill="none" stroke="#F5F3EE" strokeWidth="1.75" />
        <path d="M105 55 V85" fill="none" stroke="#F5F3EE" strokeWidth="1.75" />
        <path d="M90 62 H105 M90 78 H105" fill="none" stroke="#E85D33" strokeWidth="2" />
        <path
          d="M105 70 C130 70 140 100 160 100"
          fill="none"
          stroke="#F5F3EE"
          strokeWidth="1.5"
        />
        <text
          x="24"
          y="248"
          fill="#A8A59E"
          fontSize="11"
          fontFamily="system-ui,sans-serif"
        >
          share · wait · remember
        </text>
      </svg>
    </div>
  );
}

/** Hero: layered isometric panels — humans + AI in one session */
export function IsoHeroCollab({ className = "" }: { className?: string }) {
  return (
    <FloatWrap className={className}>
      <svg viewBox="0 0 420 320" className="h-auto w-full" aria-hidden>
        {/* back plane */}
        <path
          d="M90 120 L210 55 L330 120 L210 185 Z"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.4"
          opacity="0.55"
        />
        {/* mid session board */}
        <path
          d="M70 165 L210 90 L350 165 L210 240 Z"
          fill="rgba(20,20,20,0.04)"
          stroke="#141414"
          strokeWidth="1.85"
        />
        <path
          d="M70 165 L70 190 L210 265 L210 240"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.4"
        />
        <path
          d="M350 165 L350 190 L210 265 L210 240"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.4"
        />
        {/* floating UI slabs */}
        <path
          d="M115 155 L170 125 L225 155 L170 185 Z"
          fill="none"
          stroke="#E85D33"
          strokeWidth="1.75"
        />
        <path
          d="M200 140 L255 110 L310 140 L255 170 Z"
          fill="none"
          stroke="#141414"
          strokeWidth="1.5"
        />
        {/* avatar tokens */}
        <circle cx="145" cy="158" r="11" fill="none" stroke="#E85D33" strokeWidth="1.75" />
        <circle cx="210" cy="148" r="11" fill="none" stroke="#141414" strokeWidth="1.75" />
        <circle cx="275" cy="158" r="11" fill="none" stroke="#8A8780" strokeWidth="1.75" />
        <circle cx="145" cy="158" r="3.5" fill="#E85D33" />
        <circle cx="210" cy="148" r="3.5" fill="#141414" />
        <circle cx="275" cy="158" r="3.5" fill="#8A8780" />
        {/* link lines */}
        <path
          d="M156 158 H199 M221 148 H264"
          fill="none"
          stroke="#E85D33"
          strokeWidth="1.5"
        />
        {/* small side stack */}
        <path
          d="M40 210 L80 188 L120 210 L80 232 Z"
          fill="none"
          stroke="#8A8780"
          strokeWidth="1.25"
        />
        <path
          d="M48 225 L88 203 L128 225 L88 247 Z"
          fill="none"
          stroke="#141414"
          strokeWidth="1.25"
        />
        <path
          d="M56 240 L96 218 L136 240 L96 262 Z"
          fill="none"
          stroke="#E85D33"
          strokeWidth="1.35"
        />
      </svg>
    </FloatWrap>
  );
}
