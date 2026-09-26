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
  // True while the bar floats over the dark hero (and we're still at the top).
  // Default false so cream marketing pages don't flash invisible type.
  const [overDark, setOverDark] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      const hero = document.querySelector<HTMLElement>("[data-hero-dark]");
      // Once scrolled, force cream + ink so page text never shows through.
      setOverDark(
        y <= 8 && hero
          ? y < hero.offsetTop + hero.offsetHeight - 72
          : false
      );
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Scrolled: always cream + ink. Top-of-page over dark hero: light type on transparent.
  const useLightType = overDark && !scrolled;
  const brand = useLightType
    ? "text-[var(--text-on-dark)]"
    : "text-[var(--text)]";
  const link = useLightType
    ? "text-[var(--text-muted-on-dark)] hover:text-[var(--text-on-dark)]"
    : "text-[var(--text-muted)] hover:text-[var(--text)]";
  const ghost = useLightType
    ? "text-[var(--text-muted-on-dark)] hover:bg-white/5 hover:text-[var(--text-on-dark)]"
    : "text-[var(--text-muted)] hover:bg-black/5 hover:text-[var(--text)]";

  return (
    <header
      className={cn("landing-nav", scrolled && "landing-nav--scrolled")}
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
