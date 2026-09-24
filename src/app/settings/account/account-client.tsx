"use client";

import { UserProfile } from "@clerk/nextjs";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { clerkBaseAppearance } from "@/lib/clerk-appearance";

/**
 * Clerk-hosted account management (profile, email, password, security).
 * Branded via clerkBaseAppearance — no custom password forms.
 */
export default function AccountSettingsClient() {
  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-6" data-section="settings">
        <PageHeader
          section="settings"
          title="Account"
          description={
            <>
              Update your profile and security settings in Clerk.{" "}
              <Link
                href="/settings"
                className="font-medium section-link underline-offset-2 hover:underline"
              >
                Back to Settings
              </Link>
            </>
          }
        />
        <div
          data-testid="clerk-user-profile"
          className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]"
        >
          <UserProfile
            routing="hash"
            appearance={{
              ...clerkBaseAppearance,
              elements: {
                ...clerkBaseAppearance.elements,
                rootBox: "w-full",
                cardBox: "w-full shadow-none",
                card: "w-full rounded-none border-0 bg-transparent shadow-none",
                navbar: "border-r border-[rgba(20,20,20,0.08)] bg-[#F7F5F0]",
                scrollBox: "bg-transparent",
              },
            }}
          />        </div>
      </div>
    </main>
  );
}
