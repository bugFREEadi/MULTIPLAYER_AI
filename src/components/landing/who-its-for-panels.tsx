"use client";

import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useStageLoop } from "./ambient-loop";
import {
  Breathe,
  Diagram,
  LiveDot,
  rise,
  settle,
  stagger,
  useDiagramLive,
} from "./motion-kit";

function PanelShell({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-dark)] bg-[#0a0a0a]">
      <div className="flex items-center justify-between border-b border-[var(--border-dark)] px-3 py-2">
        <span className="card-overline text-[color:var(--text-muted-on-dark)]">
          {label}
        </span>
        <LiveDot className="size-1.5" square />
      </div>
      <motion.div variants={stagger(0.08)} className="p-3">
        {children}
      </motion.div>
    </div>
  );
}

/* ---------------------- Architecture branch compare ---------------------- */

function EngineeringScene() {
  const live = useDiagramLive();
  return (
    <PanelShell label="Session · branch compare">
      <div className="grid grid-cols-2 gap-2">
        {[
          { name: "Branch A", pick: "Postgres", active: false },
          { name: "Branch B", pick: "DynamoDB", active: true },
        ].map((b) => (
          <motion.div
            key={b.name}
            variants={rise}
            className={`relative rounded-md border px-2.5 py-2 ${
              b.active
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--border-dark)] bg-white/[0.03]"
            }`}
          >
            {b.active && (
              <motion.span
                aria-hidden
                className="pointer-events-none absolute -inset-px rounded-md border border-[var(--accent)]"
                animate={
                  live
                    ? {
                        opacity: [0, 0.9, 0],
                        boxShadow: [
                          "0 0 0 0 rgba(232,93,51,0)",
                          "0 0 18px 0 rgba(232,93,51,0.35)",
                          "0 0 0 0 rgba(232,93,51,0)",
                        ],
                      }
                    : { opacity: 0 }
                }
                transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
            <p className="text-[10px] text-[color:var(--text-muted-on-dark)]">{b.name}</p>
            <p
              className={`mt-1 text-xs font-semibold ${
                b.active ? "text-[color:var(--accent)]" : "text-[color:var(--text-on-dark)]"
              }`}
            >
              {b.pick}
            </p>
          </motion.div>
        ))}
      </div>
      <motion.p variants={rise} className="mt-2 text-[10px] text-[color:var(--text-muted-on-dark)]">
        Merge B → main · A archived in audit
      </motion.p>
    </PanelShell>
  );
}

export function WorkflowEngineering() {
  return (
    <Diagram parallax={2} lift={8}>
      <EngineeringScene />
    </Diagram>
  );
}

/* ---------------------------- Incident war room --------------------------- */

const INCIDENT_STEPS = ["Page on-call", "Freeze deploys", "Rollback edge cache"];

function IncidentScene() {
  const live = useDiagramLive();
  // how many steps are done: 2 → 3 → (reset) 1 → 2 …
  const done = useStageLoop<1 | 2 | 3>(
    [
      { stage: 2, ms: 2200 },
      { stage: 3, ms: 2600 },
      { stage: 1, ms: 1200 },
    ],
    live,
    2
  );
  return (
    <PanelShell label="Incident · SEV-2">
      <motion.div variants={rise} className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[color:var(--text-on-dark)]">Payment latency spike</p>
        <Breathe min={0.6} duration={2.6}>
          <Badge className="h-auto rounded-sm bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] text-[color:var(--accent)] hover:bg-[var(--accent-soft)]">
            Checkpoint
          </Badge>
        </Breathe>
      </motion.div>
      <ul className="mt-3 space-y-1.5 text-[11px] text-[color:var(--text-muted-on-dark)]">
        {INCIDENT_STEPS.map((s, i) => {
          const ok = i < done;
          return (
            <motion.li key={s} variants={rise} className="flex items-center gap-2">
              <span className="relative inline-flex size-3 items-center justify-center">
                <motion.span
                  className="absolute text-[color:var(--accent)]"
                  animate={{ opacity: ok ? 1 : 0, scale: ok ? 1 : 0.5 }}
                  transition={{ type: "spring", stiffness: 420, damping: 22 }}
                >
                  ✓
                </motion.span>
                <motion.span
                  className="absolute opacity-40"
                  animate={{ opacity: ok ? 0 : 0.4 }}
                  transition={{ duration: 0.25 }}
                >
                  ○
                </motion.span>
              </span>
              <span className={ok ? "text-[color:var(--text-on-dark)]" : ""}>{s}</span>
            </motion.li>
          );
        })}
      </ul>
      <motion.p variants={rise} className="mt-3 text-[10px] text-[color:var(--text-muted-on-dark)]">
        {done === 3 ? "Playbook extracted · 3 steps" : "Handoff ready · extract playbook"}
      </motion.p>
    </PanelShell>
  );
}

export function WorkflowIncident() {
  return (
    <Diagram parallax={2} lift={8}>
      <IncidentScene />
    </Diagram>
  );
}

/* ----------------------------- Auditor replay ----------------------------- */

function LegalScene() {
  const live = useDiagramLive();
  const stage = useStageLoop<0 | 1 | 2>(
    [
      { stage: 0, ms: 2400 }, // scrub to approve
      { stage: 1, ms: 1600 }, // hold on approve
      { stage: 2, ms: 2400 }, // scrub to now
    ],
    live,
    1
  );
  const pct = stage === 0 ? 22 : stage === 1 ? 58 : 92;
  return (
    <PanelShell label="Replay · auditor">
      <motion.div variants={rise} className="flex items-center gap-2">
        <Badge
          variant="outline"
          className="h-auto rounded-sm border-[var(--border-dark)] bg-white/5 px-2 py-0.5 text-[10px] text-[color:var(--text-on-dark)]"
        >
          Auditor
        </Badge>
        <span className="text-[10px] text-[color:var(--text-muted-on-dark)]">view-only</span>
      </motion.div>
      <motion.div variants={rise} className="mt-3">
        <div className="relative h-1.5 rounded-full bg-white/10">
          <motion.div
            className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]"
            initial={false}
            animate={{ width: live ? `${pct}%` : "58%" }}
            transition={{ duration: stage === 1 ? 0.3 : 2.2, ease: "easeInOut" }}
          />
          <motion.span
            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[var(--accent)] bg-[#0a0a0a]"
            initial={false}
            animate={{ left: live ? `${pct}%` : "58%", scale: stage === 1 ? 1.3 : 1 }}
            transition={{ left: { duration: stage === 1 ? 0.3 : 2.2, ease: "easeInOut" }, scale: { duration: 0.3 } }}
          />
          {/* approve marker */}
          <span className="absolute top-1/2 left-[58%] h-3 w-px -translate-y-1/2 bg-white/30" />
        </div>
        <div className="mt-2 flex justify-between text-[9px] text-[color:var(--text-muted-on-dark)]">
          <span>t0</span>
          <span className={`transition-colors duration-300 ${stage === 1 ? "text-[color:var(--accent)]" : ""}`}>
            approve
          </span>
          <span>now</span>
        </div>
      </motion.div>
      <motion.p variants={rise} className="mt-2 text-[10px] text-[color:var(--text-muted-on-dark)]">
        Every approval already on the record
      </motion.p>
    </PanelShell>
  );
}

export function WorkflowLegal() {
  return (
    <Diagram parallax={2} lift={8}>
      <LegalScene />
    </Diagram>
  );
}

/* ------------------------------ Guest session ----------------------------- */

function AgencyScene() {
  const live = useDiagramLive();
  const copied = useStageLoop<0 | 1>(
    [
      { stage: 0, ms: 3600 },
      { stage: 1, ms: 1400 },
    ],
    live,
    0
  );
  return (
    <PanelShell label="Guest session">
      <div className="flex flex-wrap gap-1.5">
        <motion.span
          variants={{
            hidden: { opacity: 0, scale: 0.6 },
            show: { opacity: 1, scale: 1, transition: { type: "spring", stiffness: 420, damping: 18 } },
          }}
        >
          <motion.span
            className="inline-flex"
            animate={live ? { scale: [1, 1.06, 1] } : { scale: 1 }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          >
            <Badge className="h-auto rounded-sm bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] text-[color:var(--accent)] hover:bg-[var(--accent-soft)]">
              Guest
            </Badge>
          </motion.span>
        </motion.span>
        <motion.span variants={settle}>
          <Badge
            variant="outline"
            className="h-auto rounded-sm border-[var(--border-dark)] bg-white/5 px-2 py-0.5 text-[10px] text-[color:var(--text-muted-on-dark)]"
          >
            Sandbox
          </Badge>
        </motion.span>
      </div>
      <motion.p
        variants={rise}
        className="mt-3 truncate rounded-md border border-[var(--border-dark)] bg-white/[0.03] px-2.5 py-2 font-mono text-[10px] text-[color:var(--text-muted-on-dark)]"
      >
        multiplayer.ai/guest/s/8f2a…
      </motion.p>
      <motion.div variants={rise}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={`mt-3 h-7 w-full rounded-md border-[var(--border-dark)] bg-transparent text-[10px] transition-colors duration-300 hover:bg-white/5 ${
            copied === 1
              ? "border-[var(--accent)]/50 text-[color:var(--accent)] hover:text-[color:var(--accent)]"
              : "text-[color:var(--text-on-dark)] hover:text-[color:var(--text-on-dark)]"
          }`}
        >
          {copied === 1 ? "Copied · expires in 7d" : "Copy scoped invite"}
        </Button>
      </motion.div>
    </PanelShell>
  );
}

export function WorkflowAgency() {
  return (
    <Diagram parallax={2} lift={8}>
      <AgencyScene />
    </Diagram>
  );
}
