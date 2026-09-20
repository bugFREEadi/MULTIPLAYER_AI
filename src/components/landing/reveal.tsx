"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { useReduceMotionSafe } from "./motion-kit";

export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  // SSR-safe: false during hydration so markup matches; real value right after.
  const reduce = useReduceMotionSafe();
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28 }}
      animate={reduce ? { opacity: 1, y: 0 } : undefined}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-10%" }}
      transition={
        reduce
          ? { opacity: { duration: 0.3 }, y: { duration: 0 } }
          : { duration: 0.55, ease: [0.22, 1, 0.36, 1], delay }
      }
    >
      {children}
    </motion.div>
  );
}
