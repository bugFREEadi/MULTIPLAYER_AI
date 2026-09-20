"use client";

import { animate, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { useStageLoop } from "./ambient-loop";
import { Breathe, Diagram, LiveDot, rise, stagger, useDiagramLive, useReduceMotionSafe } from "./motion-kit";

/* ------------------------------------------------------------------ */
/* Closer — Day 1 → Day 1000 panel                                     */
/* ------------------------------------------------------------------ */

const DAY_ONE = [
  { k: "Sessions", v: "1", sub: "blank" },
  { k: "Policies", v: "0", sub: "nothing enforced" },
  { k: "Memory", v: "—", sub: "tribal" },
];

const DAY_1000 = [
  { k: "Sessions", v: 1284, sub: "all replayable" },
  { k: "Approvals", v: 412, sub: "on the record" },
  { k: "Playbooks", v: 37, sub: "from real incidents" },
];

/** Counts up once when the panel goes live; static for reduced motion. */
function CountUp({ to, delay = 0 }: { to: number; delay?: number }) {
  const live = useDiagramLive();
  const reduce = useReduceMotionSafe();
  const [n, setN] = useState(0);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!live || started) return;
    const id = window.setTimeout(() => setStarted(true), 0);
    return () => window.clearTimeout(id);
  }, [live, started]);
  useEffect(() => {
    if (!started) return;
    const c = animate(0, to, {
      duration: 1.4,
      delay,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setN(Math.round(v)),
    });
    return () => c.stop();
  }, [started, to, delay]);
  return <>{(reduce ? to : n).toLocaleString("en-US")}</>;
}

function DayThousandScene() {
  const live = useDiagramLive();
  const mark = useStageLoop<0 | 1 | 2>(
    [0, 1, 2].map((i) => ({ stage: i as 0 | 1 | 2, ms: 1400 })),
    live,
    2
  );
  return (
    <div className="relative overflow-hidden rounded-none border border-[var(--border-dark)] bg-[var(--surface-dark)] text-[var(--text-on-dark)] shadow-[0_30px_80px_rgba(0,0,0,0.22)]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_50%_at_50%_120%,rgba(232,93,51,0.12),transparent_70%)]"
      />
      <div className="relative flex items-center justify-between border-b border-[var(--border-dark)] px-5 py-3 sm:px-7">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted-on-dark)]">
          Org timeline · acme-eng
        </span>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="h-auto rounded-none border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--accent)]"
          >
            Day 1,000
          </Badge>
          <LiveDot className="size-1.5" square />
        </div>
      </div>

      <motion.div
        variants={stagger(0.08)}
        className="relative grid gap-8 px-5 py-6 sm:px-7 lg:grid-cols-[1fr_auto_1fr] lg:items-center"
      >
        {/* Day 1 */}
        <div>
          <motion.p variants={rise} className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted-on-dark)]">
            Day 1
          </motion.p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {DAY_ONE.map((s) => (
              <motion.div
                key={s.k}
                variants={rise}
                className="rounded-none border border-[var(--border-dark)] bg-white/[0.03] px-3 py-2.5"
              >
                <p className="text-[10px] text-[var(--text-muted-on-dark)]">{s.k}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-muted-on-dark)]">{s.v}</p>
                <p className="text-[10px] text-[var(--text-muted-on-dark)]/70">{s.sub}</p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Timeline spine — markers light in sequence */}
        <motion.div variants={rise} className="flex items-center gap-3 lg:h-full lg:flex-col lg:justify-center lg:px-2">
          <div className="relative h-1 flex-1 bg-white/10 lg:h-28 lg:w-1 lg:flex-none">
            <div className="absolute inset-y-0 left-0 w-full bg-gradient-to-r from-white/20 to-[var(--accent)] lg:bg-gradient-to-b" />
            {[0.18, 0.46, 0.78].map((p, i) => {
              const on = live && mark === i;
              return (
                <motion.span
                  key={p}
                  className="absolute size-2 -translate-x-1/2 -translate-y-1/2 ring-1 ring-[var(--accent)]"
                  style={{ left: `${p * 100}%`, top: "50%" }}
                  animate={{
                    backgroundColor: on ? "#E85D33" : "#141414",
                    scale: on ? 1.5 : 1,
                    boxShadow: on ? "0 0 12px 0 rgba(232,93,51,0.6)" : "0 0 0 0 rgba(232,93,51,0)",
                  }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                />
              );
            })}
          </div>
          <Breathe min={0.5} duration={2.4} className="text-[var(--accent)] lg:rotate-90">
            →
          </Breathe>
        </motion.div>

        {/* Day 1000 */}
        <div>
          <motion.p variants={rise} className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent)]">
            Day 1,000
          </motion.p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {DAY_1000.map((s, i) => (
              <motion.div
                key={s.k}
                variants={rise}
                className="rounded-none border border-[var(--border-dark)] bg-white/[0.04] px-3 py-2.5"
              >
                <p className="text-[10px] text-[var(--text-muted-on-dark)]">{s.k}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-on-dark)]">
                  <CountUp to={s.v} delay={0.3 + i * 0.12} />
                </p>
                <p className="text-[10px] text-[var(--text-muted-on-dark)]">{s.sub}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Memory recall */}
      <motion.div variants={rise} className="relative border-t border-[var(--border-dark)] px-5 py-4 sm:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted-on-dark)]">
              Memory recall
            </p>
            <p className="mt-1 truncate text-sm text-[var(--text-on-dark)]">
              “Why did we pick Postgres for the event store?”
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <motion.span
              className="rounded-none border border-[var(--accent)]/45 bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-[10px] text-[var(--accent)]"
              animate={
                live
                  ? {
                      boxShadow: [
                        "0 0 0 0 rgba(232,93,51,0)",
                        "0 0 14px 0 rgba(232,93,51,0.35)",
                        "0 0 0 0 rgba(232,93,51,0)",
                      ],
                    }
                  : undefined
              }
              transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
            >
              ADR-042 · cited
            </motion.span>
            <span className="rounded-none border border-[var(--border-dark)] bg-white/5 px-2.5 py-1 font-mono text-[10px] text-[var(--text-muted-on-dark)]">
              session #0917 · replay
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export function DayThousandPanel() {
  return (
    <Diagram parallax={2} lift={0} amount={0.3}>
      <DayThousandScene />
    </Diagram>
  );
}

/* ------------------------------------------------------------------ */
/* Final CTA — compact dark thumbnail                                  */
/* ------------------------------------------------------------------ */

export function CtaSessionThumb() {
  return (
    <div className="relative overflow-hidden rounded-none border border-[var(--border-dark)] bg-[var(--surface-dark)] text-[var(--text-on-dark)] shadow-[0_24px_60px_rgba(0,0,0,0.2)]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_120%,rgba(232,93,51,0.12),transparent_70%)]"
      />
      <div className="relative flex items-center justify-between border-b border-[var(--border-dark)] px-4 py-2.5">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted-on-dark)]">
          Live session
        </span>
        <div className="flex items-center gap-2">
          <span className="flex -space-x-1">
            {["#E85D33", "#F5F3EE", "#A8A59E"].map((c) => (
              <span
                key={c}
                className="size-3.5 border border-[var(--surface-dark)]"
                style={{ background: c }}
              />
            ))}
          </span>
          <span className="size-1.5 bg-[var(--accent)]" />
        </div>
      </div>
      <div className="relative space-y-1.5 p-4">
        {[
          { who: "Pilot · Ada", text: "Roll out the fix to prod." },
          { who: "Agent", text: "Plan ready. 3 services, 1 migration." },
        ].map((e) => (
          <div
            key={e.who}
            className="rounded-none border border-[var(--border-dark)] bg-white/[0.03] px-3 py-1.5"
          >
            <p className="text-[9px] uppercase tracking-wide text-[var(--text-muted-on-dark)]">
              {e.who}
            </p>
            <p className="text-[11px] text-[var(--text-on-dark)]">{e.text}</p>
          </div>
        ))}
        <div className="rounded-none border border-[var(--accent)]/45 bg-[var(--accent-soft)] px-3 py-2">
          <p className="font-mono text-[9px] uppercase tracking-wide text-[var(--accent)]">
            Checkpoint · production deploy
          </p>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="rounded-none bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-white">
              Approve
            </span>
            <span className="rounded-none border border-[var(--border-dark)] px-2 py-0.5 text-[10px] text-[var(--text-on-dark)]">
              Reject
            </span>
            <span className="ml-auto font-mono text-[9px] text-[var(--text-muted-on-dark)]">
              waiting on Priya
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
