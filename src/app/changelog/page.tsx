import type { Metadata } from "next";
import { ComingSoon } from "@/components/landing/coming-soon-page";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Changelog",
  description: "Multiplayer AI product changelog — coming soon.",
};

export default function ChangelogPage() {
  return (
    <ComingSoon
      eyebrow="Resources"
      title="Changelog"
      description="Release notes aren’t published yet. When we ship meaningful product changes — sessions, governance, agents, integrations — they’ll be listed here in reverse chronological order."
    />
  );
}
