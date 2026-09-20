"use client";

import {
  motion,
  useMotionValue,
  useSpring,
} from "framer-motion";
import { useReduceMotionSafe } from "./motion-kit";
import { useEffect, useRef, useState } from "react";

const PILOT_TEXT =
  "Compare Postgres vs DynamoDB for the event store — prefer managed ops.";
const AGENT_TEXT =
  "Postgres wins on query flexibility and audit joins. DynamoDB is cheaper at write scale — tradeoff depends on…";

/**
 * 0 idle · 1 pilot typing · 2 agent streaming · 3 checkpoint raised ·
 * 4 memory recalled (hold) · 5 fade out → loop (~11s)
 */
type Stage = 0 | 1 | 2 | 3 | 4 | 5;

function useSessionLoop(enabled: boolean) {
  const [stage, setStage] = useState<Stage>(enabled ? 0 : 4);
  const [pilotN, setPilotN] = useState(enabled ? 0 : PILOT_TEXT.length);
  const [agentN, setAgentN] = useState(enabled ? 0 : AGENT_TEXT.length);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const timers = new Set<number>();

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });

    const type = (
      text: string,
      set: (n: number) => void,
      msPerChar: number
    ) =>
      new Promise<void>((resolve) => {
        let i = 0;
        const id = window.setInterval(() => {
          if (!alive) {
            window.clearInterval(id);
            return;
          }
          i += 1;
          set(i);
          if (i >= text.length) {
            window.clearInterval(id);
            timers.delete(id);
            resolve();
          }
        }, msPerChar);
        timers.add(id);
      });

    (async () => {
      while (alive) {
        setStage(0);
        setPilotN(0);
        setAgentN(0);
        await wait(600);
        if (!alive) break;

        setStage(1);
        await wait(260);
        await type(PILOT_TEXT, setPilotN, 16);
        await wait(900);
        if (!alive) break;

        setStage(2);
        await wait(520);
        await type(AGENT_TEXT, setAgentN, 28);
        await wait(450);
        if (!alive) break;

        setStage(3);
        await wait(1000);
        setStage(4);
        await wait(3200);
        setStage(5);
        await wait(600);
      }
    })();

    return () => {
      alive = false;
      timers.forEach((id) => {
        window.clearTimeout(id);
        window.clearInterval(id);
      });
    };
  }, [enabled]);

  return { stage, pilotN, agentN };
}

const ease = [0.22, 1, 0.36, 1] as const;

/** Session UI mock — ambient looping demo of a live multiplayer session. */
export function SessionMock({ className = "" }: { className?: string }) {
  const reduce = useReduceMotionSafe();
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(my, { stiffness: 120, damping: 18 });
  const ry = useSpring(mx, { stiffness: 120, damping: 18 });

  const { stage, pilotN, agentN } = useSessionLoop(!reduce);
  const streaming = stage === 2 && agentN < AGENT_TEXT.length;
  const visible = stage >= 1 && stage <= 4;
  const cost = ((agentN / AGENT_TEXT.length) * 0.42).toFixed(2);

  function onMove(e: React.MouseEvent) {
    if (reduce || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    mx.set(px * 8);
    my.set(py * -6);
  }

  function onLeave() {
    mx.set(0);
    my.set(0);
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={
        reduce
          ? undefined
          : { rotateX: rx, rotateY: ry, transformPerspective: 900 }
      }
      className={`relative overflow-hidden rounded-2xl border border-[var(--border-dark)] bg-[var(--surface-dark)] text-left text-[var(--text-on-dark)] shadow-[0_24px_80px_rgba(0,0,0,0.35)] ${className}`}
    >
      <div className="flex items-center gap-2 border-b border-[var(--border-dark)] px-4 py-3">
        <span className="size-2.5 rounded-full bg-white/25" />
        <span className="size-2.5 rounded-full bg-white/25" />
        <span className="size-2.5 rounded-full bg-white/25" />
        <span className="ml-2 text-xs text-[var(--text-muted-on-dark)]">
          Architecture decision · Live
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
          <span className="relative flex size-1.5">
            {!reduce && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--accent)] opacity-60" />
            )}
            <span className="relative inline-flex size-1.5 rounded-full bg-[var(--accent)]" />
          </span>
          Live
        </span>
      </div>

      <motion.div
        className="relative space-y-3 p-4"
        animate={{ opacity: stage === 5 || stage === 0 ? 0 : 1 }}
        transition={{ duration: 0.5, ease }}
      >
        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted-on-dark)]">
          <span className="flex items-center gap-2">
            <span className="flex -space-x-1">
              {["#E85D33", "#F5F3EE", "#A8A59E"].map((c, i) => (
                <motion.span
                  key={c}
                  className="relative flex size-3 rounded-full border border-[var(--surface-dark)]"
                  style={{ background: c }}
                  animate={reduce ? undefined : { y: [0, -1.5, 0] }}
                  transition={{ duration: 2.4, delay: i * 0.35, repeat: Infinity, ease: "easeInOut" }}
                >
                  {i === 0 && !reduce && (
                    <span
                      className="absolute -inset-0.5 animate-ping rounded-full opacity-40"
                      style={{ background: c, animationDuration: "2.4s" }}
                    />
                  )}
                </motion.span>
              ))}
            </span>
            3 online · 1 piloting
          </span>
          <span className="tabular-nums">${cost} this session</span>
        </div>

        {/* Pilot message */}
        <motion.div
          className="rounded-lg border border-[var(--border-dark)] bg-[var(--surface-dark-2)] p-3"
          initial={false}
          animate={{
            opacity: visible ? 1 : 0,
            y: visible ? 0 : 6,
          }}
          transition={{ duration: 0.45, ease }}
        >
          <p className="text-xs text-[var(--text-muted-on-dark)]">Pilot · Ada</p>
          <p className="mt-1 min-h-[1.25rem] text-sm text-[var(--text-on-dark)]">
            {PILOT_TEXT.slice(0, pilotN)}
            {stage === 1 && pilotN < PILOT_TEXT.length && (
              <span className="ml-0.5 inline-block h-3.5 w-px bg-[var(--text-on-dark)] align-middle" />
            )}
          </p>
        </motion.div>

        {/* Agent response — streams in */}
        <motion.div
          className="relative rounded-lg border border-[var(--border-dark)] bg-white/[0.03] p-3"
          initial={false}
          animate={{
            opacity: stage >= 2 && stage <= 4 ? 1 : 0,
            y: stage >= 2 && stage <= 4 ? 0 : 6,
          }}
          transition={{ duration: 0.45, ease }}
        >
          <p className="text-xs text-[var(--text-muted-on-dark)]">
            {stage >= 3 ? "Agent · paused at checkpoint" : "Agent · streaming"}
          </p>
          <p className="mt-1 min-h-[2.75rem] text-sm leading-relaxed text-[var(--text-on-dark)]">
            {AGENT_TEXT.slice(0, agentN)}
            {(streaming || (stage === 2 && agentN === 0)) && (
              <span className="ml-1 inline-block h-3 w-1.5 animate-pulse bg-[var(--accent)] align-middle" />
            )}
          </p>
        </motion.div>

        {/* Checkpoint badge — pulses in */}
        <div className="relative inline-flex">
          <motion.div
            className="relative inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-1.5 text-xs text-[var(--accent)]"
            initial={false}
            animate={{
              opacity: stage >= 3 && stage <= 4 ? 1 : 0,
              scale: stage >= 3 && stage <= 4 ? 1 : 0.96,
            }}
            transition={{ duration: 0.4, ease }}
          >
            Checkpoint: waiting for approval
          </motion.div>
          {!reduce && stage === 3 && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-full border border-[var(--accent)]/60"
              initial={{ opacity: 0.7, scale: 1 }}
              animate={{ opacity: 0, scale: 1.25 }}
              transition={{ duration: 0.9, ease: "easeOut" }}
            />
          )}
        </div>

        <div className="flex gap-2">
          <motion.div
            className="flex gap-2"
            initial={false}
            animate={{ opacity: stage >= 3 && stage <= 4 ? 1 : 0 }}
            transition={{ duration: 0.4, delay: 0.15, ease }}
          >
            {["Approve", "Reject", "Modify"].map((l) => (
              <span
                key={l}
                className="rounded-md bg-white/5 px-2 py-1 text-[10px] text-[var(--text-muted-on-dark)]"
              >
                {l}
              </span>
            ))}
          </motion.div>
          <motion.span
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-white/15 px-2 py-1 text-[10px] text-[var(--text-muted-on-dark)]"
            initial={false}
            animate={{
              opacity: stage === 4 ? 1 : 0,
              y: stage === 4 ? 0 : 4,
            }}
            transition={{ duration: 0.45, ease }}
          >
            <span className="size-1.5 rounded-sm bg-[var(--accent)]" />
            Memory recalled
          </motion.span>
        </div>
      </motion.div>
    </motion.div>
  );
}
