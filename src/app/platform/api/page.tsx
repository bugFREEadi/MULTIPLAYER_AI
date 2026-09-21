import type { Metadata } from "next";
import { ComingSoon } from "@/components/landing/coming-soon-page";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "API",
  description: "Multiplayer AI public API — coming soon.",
};

/**
 * Marketing stub at /platform/api — not /api, which is reserved for
 * Next.js Route Handlers (app/api/**).
 */
export default function PlatformApiPage() {
  return (
    <ComingSoon
      eyebrow="Platform"
      title="API"
      description="Public API docs aren’t published yet. Multiplayer AI is focused on the collaborative session layer first — shared work, roles, checkpoints, and tool permissions. Want early access later? Watch Changelog or Contact us when it ships."
    />
  );
}
