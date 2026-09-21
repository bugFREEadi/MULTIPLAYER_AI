import type { Metadata } from "next";
import { ComingSoon } from "@/components/landing/coming-soon-page";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Status",
  description: "Multiplayer AI system status — coming soon.",
};

export default function StatusPage() {
  return (
    <ComingSoon
      eyebrow="Platform"
      title="Status"
      description="A public status page isn’t live yet. Today, Multiplayer AI shows “All systems operational” in the site footer as a product-level signal. When we publish incident history and component uptime, it will live here."
    />
  );
}
