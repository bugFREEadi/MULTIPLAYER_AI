"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Menu } from "lucide-react";
import { Container } from "./container";

const LINKS = [
  { href: "/#product", label: "Product" },
  { href: "/#control-plane", label: "Platform" },
  { href: "/#governance", label: "Security" },
  { href: "/#who-its-for", label: "Customers" },
  { href: "/#pricing", label: "Pricing" },
];

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  // True while the bar floats over the dark hero — flips the type to light.
  // Default false so cream marketing pages (no hero) don't flash invisible type.
  const [overDark, setOverDark] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
      const hero = document.querySelector<HTMLElement>("[data-hero-dark]");
      setOverDark(
        hero ? window.scrollY < hero.offsetTop + hero.offsetHeight - 72 : false
      );
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const brand = overDark ? "text-[var(--text-on-dark)]" : "text-[var(--text)]";
  const link = overDark
    ? "text-[var(--text-muted-on-dark)] hover:text-[var(--text-on-dark)]"
    : "text-[var(--text-muted)] hover:text-[var(--text)]";
  const ghost = overDark
    ? "text-[var(--text-muted-on-dark)] hover:bg-white/5 hover:text-[var(--text-on-dark)]"
    : "text-[var(--text-muted)] hover:bg-black/5 hover:text-[var(--text)]";

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b transition-all ${
        scrolled
          ? overDark
            ? "border-[var(--border-dark)] bg-[#0d0d0d]/80 py-2.5 backdrop-blur-xl"
            : "border-[var(--border)] bg-[var(--bg)]/85 py-2.5 backdrop-blur-xl"
          : "border-transparent bg-transparent py-4"
      }`}
    >
      <Container className="flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-[var(--accent)] text-xs font-bold text-white">
            M
          </span>
          <span
            className={`text-sm font-semibold tracking-tight md:text-[15px] ${brand}`}
          >
            Multiplayer AI
          </span>
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className={`landing-nav-link text-sm font-medium ${link}`}
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Link
            href="/sign-in"
            className={cn(
              buttonVariants({ variant: "ghost" }),
              "font-medium",
              ghost
            )}
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className={cn(
              buttonVariants(),
              "bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
            )}
          >
            Get started
          </Link>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon" }),
              "md:hidden",
              brand
            )}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </SheetTrigger>
          <SheetContent
            side="right"
            className="border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
          >
            <SheetHeader>
              <SheetTitle className="text-[var(--text)]">Multiplayer AI</SheetTitle>
            </SheetHeader>
            <div className="mt-8 flex flex-col gap-4 px-4">
              {LINKS.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="text-lg font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  {l.label}
                </a>
              ))}
              <Link
                href="/sign-in"
                className="mt-4 text-sm font-medium text-[var(--text-muted)]"
                onClick={() => setOpen(false)}
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                onClick={() => setOpen(false)}
                className={cn(
                  buttonVariants(),
                  "justify-center bg-[var(--accent)] text-white"
                )}
              >
                Get started
              </Link>
            </div>
          </SheetContent>
        </Sheet>
      </Container>
    </header>
  );
}
