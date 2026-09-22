import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** EB Garamond italic orange — same accent as marketing pages. */
export function AuthAccent({ children }: { children: ReactNode }) {
  return (
    <span
      className="font-[family-name:var(--font-serif)] italic font-normal text-[#E85D33]"
      style={{ fontSynthesis: "none" }}
    >
      {children}
    </span>
  );
}

/**
 * Minimal cream auth page chrome around Clerk SignIn / SignUp.
 * Not the full marketing shell — quiet product-entry surface.
 */
export function AuthShell({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lead: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "light auth-shell min-h-screen bg-[#F7F5F0] text-[#141414] antialiased",
        "font-[family-name:var(--font-sans)]"
      )}
      style={{ colorScheme: "light" }}
    >
      <header className="border-b border-[rgba(20,20,20,0.06)]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-md bg-[#E85D33] text-xs font-bold text-white">
              M
            </span>
            <span className="text-sm font-semibold tracking-tight text-[#141414]">
              Multiplayer AI
            </span>
          </Link>
          <Link
            href="/"
            className="text-[13px] font-medium text-[#5C5A55] transition-colors hover:text-[#141414]"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[28rem] flex-col px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[color-mix(in_srgb,#E85D33_42%,#a8a59e)] sm:text-[12px]">
          {eyebrow}
        </p>
        <h1 className="mt-3 text-[clamp(1.875rem,5vw,2.25rem)] font-medium leading-[1.15] tracking-[-0.03em] text-[#141414] text-balance">
          {title}
        </h1>
        <p className="mt-3 max-w-md text-[16px] font-normal leading-relaxed text-[#5C5A55] sm:text-[17px]">
          {lead}
        </p>

        <div className="mt-8 w-full">{children}</div>

        <p className="mt-10 text-center text-[13px] text-[#8A8780]">
          <Link href="/" className="hover:text-[#5C5A55]">
            Home
          </Link>
          <span className="mx-2 text-[rgba(20,20,20,0.2)]" aria-hidden>
            ·
          </span>
          <Link href="/privacy" className="hover:text-[#5C5A55]">
            Privacy
          </Link>
          <span className="mx-2 text-[rgba(20,20,20,0.2)]" aria-hidden>
            ·
          </span>
          <Link href="/terms" className="hover:text-[#5C5A55]">
            Terms
          </Link>
        </p>
      </main>
    </div>
  );
}

/** Unavailable / missing-keys state — same cream chrome. */
export function AuthUnavailable({ mode }: { mode: "sign-in" | "sign-up" }) {
  const label = mode === "sign-in" ? "Sign in" : "Sign up";
  return (
    <AuthShell
      eyebrow="Account"
      title={
        <>
          {label} <AuthAccent>unavailable</AuthAccent>
        </>
      }
      lead="Add real Clerk keys to .env.local, restart the dev server, then reload this page."
    >
      <div className="rounded-none border border-dashed border-[rgba(20,20,20,0.14)] bg-[#FFFCFA] px-5 py-6 text-[15px] leading-6 text-[#5C5A55]">
        Set{" "}
        <code className="text-[13px] text-[#141414]">
          NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
        </code>{" "}
        and{" "}
        <code className="text-[13px] text-[#141414]">CLERK_SECRET_KEY</code>{" "}
        (non-placeholder), then try again.
      </div>
    </AuthShell>
  );
}
