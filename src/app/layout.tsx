import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { EB_Garamond, Outfit } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";
import { cn } from "@/lib/utils";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

const garamond = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-serif",
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Multiplayer AI — Collaborative AI Infrastructure",
  description:
    "The collaboration layer that makes AI as team-oriented as Google Docs, as structured as Jira, and as indispensable as Slack.",
};

function hasRealClerkKeys() {
  return (
    Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    Boolean(process.env.CLERK_SECRET_KEY) &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.includes("placeholder") &&
    !process.env.CLERK_SECRET_KEY?.includes("placeholder")
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={cn("dark", outfit.variable, garamond.variable, outfit.className)}
    >
      <body
        className="min-h-screen bg-background font-sans text-foreground antialiased"
        style={
          {
            // legacy alias — some surfaces still reference --font-grotesk
            "--font-grotesk": "var(--font-sans)",
          } as CSSProperties
        }
      >
        <TooltipProvider delay={200}>
          {hasRealClerkKeys() ? (
            <ClerkProvider afterSignOutUrl="/sign-in">{children}</ClerkProvider>
          ) : (
            children
          )}
        </TooltipProvider>
      </body>
    </html>
  );
}
