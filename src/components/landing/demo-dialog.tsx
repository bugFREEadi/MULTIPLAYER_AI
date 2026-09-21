"use client";

import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SessionMock } from "./session-mock";

/**
 * Hero “Watch demo” — opens a modal with a live product preview until a
 * recorded walkthrough video is ready. Swap the preview well for a real
 * <video> / YouTube embed when available.
 */
export function DemoDialog({
  triggerClassName,
}: {
  triggerClassName?: string;
}) {
  return (
    <Dialog>
      <DialogTrigger
        className={cn(
          buttonVariants({ size: "lg", variant: "ghost" }),
          triggerClassName
        )}
      >
        Watch demo
      </DialogTrigger>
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

        {/* Preview well — replace with <video> when we have a real demo file */}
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
            {/* TODO: replace this preview with a hosted demo video / Loom / YouTube */}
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
