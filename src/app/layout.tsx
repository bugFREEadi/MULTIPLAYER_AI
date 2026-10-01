import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { EB_Garamond, Outfit } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ToastProvider } from "@/components/app-toast";
import "./globals.css";
import { clerkBaseAppearance } from "@/lib/clerk-appearance";
import { cn } from "@/lib/utils";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

/** Sparse italic accent words only — weight 400 italic. */
const garamond = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-serif",
  weight: ["400"],
  style: ["italic"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.APP_URL?.replace(/\/$/, "") ||
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      "https://multiplayer.ai"
  ),
  title: {
    default: "Multiplayer AI — Collaborative AI Infrastructure",
    template: "%s · Multiplayer AI",
  },
  description:
    "The collaboration layer that makes AI as team-oriented as Google Docs, as structured as Jira, and as indispensable as Slack.",
  applicationName: "Multiplayer AI",
  keywords: [
    "multiplayer AI",
    "collaborative AI",
    "AI sessions",
    "checkpoints",
    "AI governance",
    "team memory",
  ],
  authors: [{ name: "Multiplayer AI" }],
  creator: "Multiplayer AI",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon", type: "image/png", sizes: "32x32" },
    ],
    apple: [{ url: "/apple-icon", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Multiplayer AI",
    title: "AI work, finally multiplayer.",
    description:
      "Shared sessions where teams and agents co-pilot live, pause for human approval, branch parallel reasoning, and keep institutional memory.",
    images: [
      {
        url: "/og.png",
        width: 1376,
        height: 768,
        alt: "Multiplayer AI — AI work, finally multiplayer.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI work, finally multiplayer.",
    description:
      "Shared sessions where teams and agents co-pilot live — checkpoints, branching, and team memory.",
    images: ["/og.png"],
  },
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
      className={cn(outfit.variable, garamond.variable, outfit.className)}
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
          <ToastProvider>
          {hasRealClerkKeys() ? (
            <ClerkProvider
              afterSignOutUrl="/sign-in"
              appearance={clerkBaseAppearance}
            >
              {children}
            </ClerkProvider>
          ) : (
            children
          )}
          </ToastProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
