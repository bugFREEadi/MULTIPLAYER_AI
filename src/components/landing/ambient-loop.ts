"use client";

import { useInView, useReducedMotion } from "framer-motion";
import { useEffect, useState, type RefObject } from "react";

export type StageStep<T extends number> = { stage: T; ms: number };

/**
 * Cycles through `timeline` (set stage, wait ms, next…) forever while
 * `enabled`. Returns `fallback` (the finished/static state) when disabled.
 */
export function useStageLoop<T extends number>(
  timeline: StageStep<T>[],
  enabled: boolean,
  fallback: T
): T {
  const [stage, setStage] = useState<T>(timeline[0].stage);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer = 0;
    let i = 0;
    const step = () => {
      if (!alive) return;
      const s = timeline[i % timeline.length];
      setStage(s.stage);
      i += 1;
      timer = window.setTimeout(step, s.ms);
    };
    // Kick off on the next tick so the first stage is applied from a callback
    timer = window.setTimeout(step, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // timeline is treated as static per component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Disabled (offscreen / reduced motion) → present the finished state
  return enabled ? stage : fallback;
}

/** In-view + motion-preference gate for ambient loops. */
export function useAmbientEnabled<E extends Element>(
  ref: RefObject<E | null>,
  amount = 0.35
) {
  const inView = useInView(ref, { amount });
  const reduce = useReducedMotion();
  // Reduced motion → never enabled, so consumers render their static fallback.
  return { enabled: inView && !reduce, reduce: !!reduce };
}
