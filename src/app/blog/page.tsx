import type { Metadata } from "next";
import { ComingSoon } from "@/components/landing/coming-soon-page";
import "@/components/landing/landing.css";

export const metadata: Metadata = {
  title: "Blog",
  description: "Multiplayer AI blog — coming soon.",
};

export default function BlogPage() {
  return (
    <ComingSoon
      eyebrow="Resources"
      title="Blog"
      description="The blog isn’t live yet. We’ll publish product notes, governance patterns, and build-in-public updates here. Until then, follow the product story on the homepage."
    />
  );
}
