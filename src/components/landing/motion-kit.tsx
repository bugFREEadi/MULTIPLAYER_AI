"use client";

import {
  motion,
  useInView,
  useMotionValue,
  useSpring,
  type Variants,
} from "framer-motion";
import {
  createContext,
  useContext,
  useRef,
  useSyncExternalStore,
  type ReactNode,
  type MouseEvent,
} from "react";

/* ------------------------------------------------------------------ */
/* SSR-safe reduced-motion flag                                         */
/* ------------------------------------------------------------------ */

const RM_QUERY = "(prefers-reduced-motion: reduce)";
function subscribeRM(cb: () => void) {
  const mq = window.matchMedia(RM_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/**
 * Like framer's useReducedMotion, but guaranteed `false` during SSR *and*
 * hydration, so server/client markup match. Flips to the real value right
 * after hydration.
 */
export function useReduceMotionSafe() {
  return useSyncExternalStore(
    subscribeRM,
    () => window.matchMedia(RM_QUERY).matches,
    () => false
  );
}

/* ------------------------------------------------------------------ */
/* Shared animation vocabulary for every diagram / mock on the page     */
/* ------------------------------------------------------------------ */

export const EASE = [0.22, 1, 0.36, 1] as const;

/** Parent: children stagger in. */
export const stagger = (step = 0.08, delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: step, delayChildren: delay } },
});

/** Child: fade + rise. */
export const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

/** Child: fade + settle from slightly larger. */
export const settle: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  show: { opacity: 1, scale: 1, transition: { duration: 0.45, ease: EASE } },
};

/** Child: SVG path draws itself. */
export const draw: Variants = {
  hidden: { pathLength: 0, opacity: 0 },
  show: {
    pathLength: 1,
    opacity: 1,
    transition: { pathLength: { duration: 0.9, ease: "easeInOut" }, opacity: { duration: 0.2 } },
  },
};

/* ------------------------------------------------------------------ */
/* Diagram wrapper: enter + hover intensify + live flag for idle loops  */
/* ------------------------------------------------------------------ */

const LiveCtx = createContext(false);

/** True when the nearest <Diagram> is in view and motion is allowed. Drive idle loops with it. */
export function useDiagramLive() {
  return useContext(LiveCtx);
}

export function Diagram({
  children,
  className = "",
  parallax = 3,
  once = true,
  amount = 0.3,
  hover = true,
  lift = 16,
}: {
  children: ReactNode;
  className?: string;
  /** Max px the diagram shifts toward the pointer on hover (desktop). 0 disables. */
  parallax?: number;
  once?: boolean;
  amount?: number;
  hover?: boolean;
  /** Enter rise in px. Use 0 when a parent already animates position (e.g. AnimatePresence swap). */
  lift?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReduceMotionSafe();
  const inView = useInView(ref, { amount: 0.15 });
  const live = inView && !reduce;

  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 140, damping: 20 });
  const y = useSpring(my, { stiffness: 140, damping: 20 });

  function onMove(e: MouseEvent) {
    if (reduce || !parallax || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    mx.set(((e.clientX - r.left) / r.width - 0.5) * parallax * 2);
    my.set(((e.clientY - r.top) / r.height - 0.5) * parallax * 2);
  }
  function onLeave() {
    mx.set(0);
    my.set(0);
  }

  return (
    <LiveCtx.Provider value={live}>
      <motion.div
        ref={ref}
        className={`group/diagram ${className}`}
        onMouseMove={hover ? onMove : undefined}
        onMouseLeave={hover ? onLeave : undefined}
        initial="hidden"
        // reduced motion: show immediately (opacity only), don't wait for scroll
        animate={reduce ? "show" : undefined}
        whileInView="show"
        viewport={{ once, amount }}
        variants={{
          hidden: { opacity: 0, y: lift },
          show: {
            opacity: 1,
            y: 0,
            transition: reduce
              ? { opacity: { duration: 0.3 }, y: { duration: 0 } }
              : { duration: 0.55, ease: EASE },
          },
        }}
        style={reduce || !hover ? undefined : { x, y }}
      >
        {children}
      </motion.div>
    </LiveCtx.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* Small idle atoms                                                    */
/* ------------------------------------------------------------------ */

/** Presence / status dot with a soft ping while live. */
export function LiveDot({
  className = "size-1.5",
  color = "var(--accent)",
  square = false,
}: {
  className?: string;
  color?: string;
  square?: boolean;
}) {
  const live = useDiagramLive();
  const r = square ? "rounded-none" : "rounded-full";
  return (
    <span className={`relative inline-flex ${className}`}>
      {live && (
        <span
          className={`absolute inline-flex size-full animate-ping ${r} opacity-60`}
          style={{ background: color }}
        />
      )}
      <span className={`relative inline-flex size-full ${r}`} style={{ background: color }} />
    </span>
  );
}

/** Streaming caret. */
export function Caret({ className = "" }: { className?: string }) {
  const live = useDiagramLive();
  return (
    <span
      className={`ml-1 inline-block h-3 w-1 bg-[var(--accent)] align-middle ${
        live ? "animate-pulse" : ""
      } ${className}`}
    />
  );
}

/** Wraps a child in a slow opacity breathe while live. */
export function Breathe({
  children,
  className = "",
  min = 0.55,
  duration = 3.2,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  min?: number;
  duration?: number;
  delay?: number;
}) {
  const live = useDiagramLive();
  return (
    <motion.span
      className={className}
      animate={live ? { opacity: [1, min, 1] } : { opacity: 1 }}
      transition={{ duration, delay, repeat: Infinity, ease: "easeInOut" }}
    >
      {children}
    </motion.span>
  );
}
