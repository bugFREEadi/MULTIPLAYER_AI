import type { Metadata } from "next";
import { ComingSoon } from "@/components/landing/coming-soon-page";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Docs",
  description: "Multiplayer AI documentation — coming soon.",
};

export default function DocsPage() {
  return (
    <ComingSoon
      eyebrow="Resources"
      title="Docs"
      description="Product docs aren’t published yet. Until then, the landing page is the source of truth for sessions, roles, checkpoints, branching, memory, and governance. Full docs will land here as the product hardens."
    />
  );
}
