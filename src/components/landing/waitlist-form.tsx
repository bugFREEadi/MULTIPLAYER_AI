"use client";

import { useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Landing waitlist capture.
 * TODO: replace console placeholder with a real email-list provider
 * (Loops, Resend audience, Clerk waitlist, ConvertKit, etc.).
 */
export function WaitlistForm({ className }: { className?: string }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "ok" | "err">("idle");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setStatus("err");
      return;
    }
    // Placeholder — no backend yet
    console.info(
      "[waitlist] placeholder submit — integrate email provider later:",
      trimmed
    );
    setStatus("ok");
    setEmail("");
  }

  return (
    <div className={cn("mx-auto w-full max-w-xl text-center", className)}>
      <p className="text-[0.95rem] font-normal text-[var(--text-muted)] sm:text-base">
        Be first to know when new capabilities ship.
      </p>
      {status === "ok" ? (
        <p
          role="status"
          className="mt-5 text-sm font-medium text-[var(--accent)]"
        >
          You’re on the list — we’ll be in touch.
        </p>
      ) : (
        <form
          onSubmit={onSubmit}
          className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-stretch"
          noValidate
        >
          <label className="sr-only" htmlFor="waitlist-email">
            Work email
          </label>
          <input
            id="waitlist-email"
            type="email"
            name="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (status === "err") setStatus("idle");
            }}
            placeholder="you@company.com"
            className={cn(
              "h-11 w-full flex-1 rounded-none border bg-[var(--bg-white)] px-4 text-[0.9375rem] text-[var(--text)] outline-none transition-[border-color,box-shadow]",
              "placeholder:text-[var(--text-faint)]",
              "focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20",
              status === "err"
                ? "border-red-400/70"
                : "border-[var(--border)]"
            )}
          />
          <button
            type="submit"
            className={cn(
              buttonVariants({ size: "lg" }),
              "h-11 shrink-0 rounded-none bg-[var(--accent)] px-6 font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Join the waitlist
          </button>
        </form>
      )}
      {status === "err" ? (
        <p role="alert" className="mt-2 text-left text-xs text-red-600 sm:text-center">
          Enter a valid email to join.
        </p>
      ) : null}
      <p className="mt-3 text-[11px] text-[var(--text-faint)]">
        No spam. Unsubscribe anytime.
      </p>
    </div>
  );
}
