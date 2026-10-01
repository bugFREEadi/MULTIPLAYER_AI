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

function paintedBackgroundIsDark(start: HTMLElement | null) {
  let node = start;
  while (node) {
    const bg = getComputedStyle(node).backgroundColor;
    const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (match) {
      const alpha = match[4] === undefined ? 1 : Number(match[4]);
      if (alpha >= 0.5) {
        const r = Number(match[1]);
        const g = Number(match[2]);
        const b = Number(match[3]);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.35;
      }
    }
    node = node.parentElement;
  }
  return false;
}

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  // True only while the transparent bar sits on the homepage's dark hero.
  // Cream pages also mark a header with data-hero-dark, but that band does
  // not paint under the bar, so light type would disappear on #F7F5F0.
  const [overDark, setOverDark] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      const hero = document.querySelector<HTMLElement>("[data-hero-dark]");
      const rect = hero?.getBoundingClientRect();
      const coversBar = Boolean(rect && rect.top <= 8 && rect.bottom > 72);
      setOverDark(y <= 8 && coversBar && paintedBackgroundIsDark(hero));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const tone = overDark && !scrolled ? "light" : "ink";

  return (
    <header
      className={cn("landing-nav", scrolled && "landing-nav--scrolled")}
      data-tone={tone}
    >
      <Container className="flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-[var(--accent)] text-xs font-bold text-white">
            M
          </span>
          <span className="landing-nav-brand text-sm font-semibold tracking-tight md:text-[15px]">
            Multiplayer AI
          </span>
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="landing-nav-link text-sm font-medium"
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
              "landing-nav-ghost font-medium"
            )}
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className={cn(
              buttonVariants(),
              "landing-nav-cta font-semibold"
            )}
          >
            Get started
          </Link>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon" }),
              "landing-nav-brand md:hidden"
            )}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </SheetTrigger>
          <SheetContent
            side="right"
            className="landing-nav-sheet border-[var(--border)] bg-[#F7F5F0] text-[#141414]"
          >
            <SheetHeader>
              <SheetTitle className="text-[#141414]">Multiplayer AI</SheetTitle>
            </SheetHeader>
            <div className="mt-8 flex flex-col gap-4 px-4">
              {LINKS.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="landing-nav-link text-lg font-medium"
                >
                  {l.label}
                </a>
              ))}
              <Link
                href="/sign-in"
                className="landing-nav-link mt-4 text-sm font-medium"
                onClick={() => setOpen(false)}
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                onClick={() => setOpen(false)}
                className={cn(
                  buttonVariants(),
                  "landing-nav-cta justify-center"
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
