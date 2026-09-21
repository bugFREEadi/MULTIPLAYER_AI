"use client";

import { motion, type Variants } from "framer-motion";
import type { ReactNode } from "react";
import { useReduceMotionSafe } from "./motion-kit";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const itemVariants = (slide: boolean): Variants => ({
  hidden: { opacity: 0, y: slide ? 20 : 0 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: EASE_OUT },
  },
});

/**
 * Scroll-triggered fade + slight rise. Fires once when it enters view.
 * Disabled entirely under prefers-reduced-motion (content shows immediately).
 */
export function Reveal({
  children,
  className,
  delay = 0,
  /** Vertical rise in px. Use 0 when a transform would break sticky. */
  y = 20,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const reduce = useReduceMotionSafe();
  if (reduce) {
    return <div className={className}>{children}</div>;
  }
  const slide = y !== 0;
  return (
    <motion.div
      className={className}
      initial={slide ? { opacity: 0, y } : { opacity: 0 }}
      whileInView={slide ? { opacity: 1, y: 0 } : { opacity: 1 }}
      viewport={{ once: true, amount: 0.18, margin: "0px 0px -6% 0px" }}
      transition={{ duration: 0.55, ease: EASE_OUT, delay }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Parent for staggered children (feature cards, use-case grids).
 * Children should be <RevealItem>.
 */
export function RevealGroup({
  children,
  className,
  staggerDelay = 0.1,
}: {
  children: ReactNode;
  className?: string;
  staggerDelay?: number;
}) {
  const reduce = useReduceMotionSafe();
  if (reduce) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.12, margin: "0px 0px -6% 0px" }}
      variants={{
        hidden: {},
        show: {
          transition: { staggerChildren: staggerDelay, delayChildren: 0.04 },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({
  children,
  className,
  slide = true,
}: {
  children: ReactNode;
  className?: string;
  slide?: boolean;
}) {
  const reduce = useReduceMotionSafe();
  if (reduce) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div className={className} variants={itemVariants(slide)}>
      {children}
    </motion.div>
  );
}
