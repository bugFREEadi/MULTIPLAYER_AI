"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SessionMock } from "./session-mock";

type DemoCtxValue = {
  open: boolean;
  openDemo: () => void;
  setOpen: (open: boolean) => void;
};

const DemoCtx = createContext<DemoCtxValue | null>(null);

export function useDemo() {
  const ctx = useContext(DemoCtx);
  if (!ctx) {
    throw new Error("useDemo must be used within <DemoProvider>");
  }
  return ctx;
}

/** Safe outside provider (footer on stub pages → Link to /#demo). */
export function useDemoOptional() {
  return useContext(DemoCtx);
}

function isDemoUrl() {
  if (typeof window === "undefined") return false;
  const hash = window.location.hash.replace(/^#/, "");
  const params = new URLSearchParams(window.location.search);
  return hash === "demo" || params.get("demo") === "1";
}

function clearDemoFromUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  let changed = false;
  if (url.hash === "#demo") {
    url.hash = "";
    changed = true;
  }
  if (url.searchParams.get("demo") === "1") {
    url.searchParams.delete("demo");
    changed = true;
  }
  if (changed) {
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", next || "/");
  }
}

function markDemoInUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (url.pathname === "/" || url.pathname === "") {
    if (url.hash !== "#demo") {
      window.history.replaceState(null, "", `${url.pathname}${url.search}#demo`);
    }
  }
}

/**
 * Hosts one shared demo dialog. Wrap the landing page so hero Watch demo,
 * footer Demo, `/#demo`, and `/?demo=1` all open the same modal.
 */
export function DemoProvider({ children }: { children: ReactNode }) {
  const [open, setOpenState] = useState(false);

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    if (next) markDemoInUrl();
    else clearDemoFromUrl();
  }, []);

  const openDemo = useCallback(() => setOpen(true), [setOpen]);

  useEffect(() => {
    function sync() {
      if (isDemoUrl()) setOpenState(true);
    }
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  return (
    <DemoCtx.Provider value={{ open, openDemo, setOpen }}>
      {children}
      <DemoModal open={open} onOpenChange={setOpen} />
    </DemoCtx.Provider>
  );
}

function DemoModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "gap-0 overflow-hidden border-[var(--border)] bg-[var(--bg-white)] p-0 text-[var(--text)]",
          "sm:max-w-3xl"
        )}
      >
        <DialogHeader className="space-y-1.5 px-5 pt-5 sm:px-6 sm:pt-6">
          <DialogTitle className="text-left text-lg font-semibold tracking-tight sm:text-xl">
            Product demo
          </DialogTitle>
          <DialogDescription className="text-left text-[var(--text-muted)]">
            Live preview of a shared session — streaming, presence, and
            checkpoints. A recorded walkthrough video is coming soon.
          </DialogDescription>
        </DialogHeader>

        <div className="relative mx-5 mt-4 overflow-hidden rounded-none border border-[var(--border-dark)] bg-[#0a0a0a] sm:mx-6">
          <div className="flex items-center justify-between border-b border-[var(--border-dark)] px-3 py-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted-on-dark)]">
              Preview · live session
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--accent)] opacity-60" />
                <span className="relative inline-flex size-1.5 rounded-full bg-[var(--accent)]" />
              </span>
              Live
            </span>
          </div>
          <div className="p-3 sm:p-4">
            <SessionMock className="rounded-none border-0 shadow-none" />
          </div>
          <p className="border-t border-[var(--border-dark)] px-3 py-2 text-center text-[10px] text-[var(--text-muted-on-dark)]">
            Recorded walkthrough video not uploaded yet — this is a live UI
            preview.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 px-5 py-5 sm:px-6">
          <Link
            href="/sign-up"
            className={cn(
              buttonVariants(),
              "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Book a walkthrough
          </Link>
          <Link
            href="/sign-up"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "rounded-none border-[var(--border)] bg-transparent text-[var(--text)] hover:bg-black/5"
            )}
          >
            Get started
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Hero / CTA trigger — opens the shared demo modal via openDemo(). */
export function DemoDialog({
  triggerClassName,
  triggerLabel = "Watch demo",
  triggerVariant = "cta",
}: {
  triggerClassName?: string;
  triggerLabel?: string;
  triggerVariant?: "cta" | "text";
}) {
  const { openDemo } = useDemo();

  return (
    <button
      type="button"
      id={triggerVariant === "cta" ? "demo" : undefined}
      onClick={openDemo}
      className={cn(
        triggerVariant === "cta" &&
          buttonVariants({ size: "lg", variant: "ghost" }),
        triggerClassName
      )}
    >
      {triggerLabel}
    </button>
  );
}

/**
 * Footer Demo link: opens shared modal on the landing page, otherwise
 * navigates to `/#demo` so the homepage opens the same experience.
 */
export function DemoFooterLink({ className }: { className?: string }) {
  const demo = useDemoOptional();

  if (demo) {
    return (
      <button
        type="button"
        className={cn("footer-link cursor-pointer border-0 bg-transparent p-0 text-left", className)}
        onClick={demo.openDemo}
      >
        Demo
      </button>
    );
  }

  return (
    <Link href="/#demo" className={cn("footer-link", className)}>
      Demo
    </Link>
  );
}
