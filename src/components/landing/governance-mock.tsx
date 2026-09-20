"use client";

import { motion } from "framer-motion";
import { useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useAmbientEnabled, useStageLoop } from "./ambient-loop";

/**
 * 0 idle · 1–4 rules evaluate (IF, OR, OR, THEN) · 5 checkpoint raised ·
 * 6 Approve pressed · 7 approved + audit logged (hold) · 8 fade to idle
 */
type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const TIMELINE: { stage: Stage; ms: number }[] = [
  { stage: 0, ms: 900 },
  { stage: 1, ms: 750 },
  { stage: 2, ms: 600 },
  { stage: 3, ms: 600 },
  { stage: 4, ms: 950 },
  { stage: 5, ms: 1700 },
  { stage: 6, ms: 450 },
  { stage: 7, ms: 3600 },
  { stage: 8, ms: 650 },
];

const RULES: { kw: string; body: string; matched?: boolean; then?: boolean }[] = [
  { kw: "IF", body: "tool_call = prod.deploy", matched: true },
  { kw: "OR", body: "spend > $10,000" },
  { kw: "OR", body: "keyword ∈ {PII, delete, production}" },
  { kw: "THEN", body: "raise checkpoint → role: Owner / VP", then: true },
];

const ease = [0.22, 1, 0.36, 1] as const;

/** Readable Policy → Checkpoint → Approve → Audit product mock, running as an ambient loop. */
export function GovernanceMock() {
  const ref = useRef<HTMLDivElement>(null);
  const { enabled, reduce } = useAmbientEnabled(ref);
  const stage = useStageLoop<Stage>(TIMELINE, enabled, 7);

  const evaluating = stage >= 1 && stage <= 4;
  const raised = stage >= 5 && stage <= 7;
  const approved = stage === 7;
  const dimAll = stage === 0 || stage === 8;

  return (
    <div
      ref={ref}
      className="rounded-none border border-[var(--border-dark)] bg-[#0a0a0a] text-[color:var(--text-on-dark)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-dark)] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-[color:var(--text-muted-on-dark)]">
            Policy engine
          </span>
          <Badge className="h-auto rounded-none bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[color:var(--accent)] hover:bg-[var(--accent-soft)]">
            {evaluating ? "Evaluating" : "Live"}
          </Badge>
        </div>
        <div className="hidden items-center gap-1.5 sm:flex">
          {["Pilot", "Approver", "Auditor"].map((r) => (
            <Badge
              key={r}
              variant="outline"
              className={`h-auto rounded-none border-[var(--border-dark)] px-2 py-0.5 text-[10px] font-medium transition-colors duration-500 ${
                (r === "Approver" && (stage === 5 || stage === 6)) ||
                (r === "Auditor" && approved)
                  ? "bg-[var(--accent-soft)] text-[color:var(--accent)]"
                  : "bg-white/5 text-[color:var(--text-muted-on-dark)]"
              }`}
            >
              {r}
            </Badge>
          ))}
        </div>
      </div>

      {/* Rules — highlight in sequence */}
      <div className="space-y-1 border-b border-[var(--border-dark)] px-4 py-3.5 font-mono text-[11px] leading-relaxed text-[color:var(--text-muted-on-dark)] sm:px-5 sm:text-xs">
        {RULES.map((r, i) => {
          const idx = (i + 1) as Stage;
          const active = stage === idx;
          const evaluated = stage > idx && !dimAll;
          const lit = active || (evaluated && (r.matched || r.then));
          return (
            <div
              key={r.kw + r.body}
              className={`relative -mx-2 flex items-center justify-between gap-3 px-2 py-0.5 transition-colors duration-300 ${
                active ? "bg-white/[0.05]" : "bg-transparent"
              } ${r.then ? "mt-1.5" : ""}`}
            >
              <span
                aria-hidden
                className={`absolute inset-y-0 left-0 w-px bg-[var(--accent)] transition-opacity duration-300 ${
                  active ? "opacity-100" : "opacity-0"
                }`}
              />
              <p
                className={`transition-opacity duration-500 ${
                  lit
                    ? "opacity-100"
                    : evaluated || dimAll || !enabled
                      ? "opacity-70"
                      : "opacity-45"
                } ${r.then ? "text-[color:var(--text-on-dark)]" : ""}`}
              >
                <span className="text-[color:var(--accent)]">{r.kw}</span>{" "}
                {r.body}
              </p>
              <span
                className={`shrink-0 text-[10px] transition-opacity duration-400 ${
                  evaluated && !dimAll ? "opacity-100" : "opacity-0"
                } ${
                  r.matched || r.then
                    ? "text-[color:var(--accent)]"
                    : "text-[color:var(--text-muted-on-dark)]/70"
                }`}
              >
                {r.then ? "fired" : r.matched ? "✓ match" : "—"}
              </span>
            </div>
          );
        })}
      </div>

      {/* Checkpoint — appears when THEN fires */}
      <motion.div
        className="border-b border-[var(--border-dark)] px-4 py-4 sm:px-5"
        initial={false}
        animate={{ opacity: raised || !enabled ? 1 : 0.22 }}
        transition={{ duration: 0.5, ease }}
      >
        <div className="flex items-start gap-2">
          <span className="relative mt-1.5 flex size-2 shrink-0">
            {!reduce && stage === 5 && (
              <motion.span
                aria-hidden
                className="absolute -inset-1 bg-[var(--accent)]/50"
                initial={{ opacity: 0.8, scale: 0.6 }}
                animate={{ opacity: 0, scale: 2.2 }}
                transition={{ duration: 0.9, ease: "easeOut" }}
              />
            )}
            <span className="relative size-2 rounded-none bg-[var(--accent)]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[color:var(--text-on-dark)]">
              {approved ? "Checkpoint approved" : "Checkpoint raised"}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-[color:var(--text-muted-on-dark)]">
              Agent requested write access to prod deploy pipeline.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <motion.div
                initial={false}
                animate={{
                  scale: stage === 6 ? 0.94 : 1,
                  filter: stage === 6 ? "brightness(1.25)" : "brightness(1)",
                }}
                transition={{ duration: 0.18 }}
              >
                <Button
                  type="button"
                  size="sm"
                  tabIndex={-1}
                  className={`h-8 rounded-none px-3 text-xs font-semibold transition-colors duration-500 ${
                    approved
                      ? "bg-[var(--accent-soft)] text-[color:var(--accent)] hover:bg-[var(--accent-soft)]"
                      : "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                  }`}
                >
                  {approved ? "Approved ✓" : "Approve"}
                </Button>
              </motion.div>
              {["Reject", "Modify"].map((l) => (
                <Button
                  key={l}
                  type="button"
                  size="sm"
                  variant="outline"
                  tabIndex={-1}
                  className={`h-8 rounded-none border-[var(--border-dark)] bg-transparent px-3 text-xs text-[color:var(--text-on-dark)] transition-opacity duration-500 hover:bg-white/5 hover:text-[color:var(--text-on-dark)] ${
                    approved ? "opacity-40" : "opacity-100"
                  }`}
                >
                  {l}
                </Button>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-[color:var(--text-muted-on-dark)]">
              {approved ? (
                <>
                  <span className="text-[color:var(--accent)]">Approved</span> by
                  Priya (VP Eng) · session resumed
                </>
              ) : (
                <>Waiting on: Priya (VP Eng) · Auditor on</>
              )}
            </p>
          </div>
        </div>
      </motion.div>

      {/* Audit trail — rows log as events happen */}
      <div className="px-4 py-4 sm:px-5">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[color:var(--text-muted-on-dark)]">
          Audit trail
        </p>
        <Separator className="my-3 bg-[var(--border-dark)]" />
        <ul className="space-y-1.5 font-mono text-[11px] text-[color:var(--text-muted-on-dark)]">
          <motion.li
            initial={false}
            animate={{ opacity: raised || !enabled ? 1 : 0, x: raised || !enabled ? 0 : -4 }}
            transition={{ duration: 0.4, ease }}
          >
            14:02 policy matched · 14:02 paused
          </motion.li>
          <motion.li
            initial={false}
            animate={{ opacity: approved || !enabled ? 1 : 0, x: approved || !enabled ? 0 : -4 }}
            transition={{ duration: 0.4, ease }}
          >
            14:11 approved · session resumed
          </motion.li>
        </ul>
      </div>
    </div>
  );
}
