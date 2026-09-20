import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { setFlash } from "@/lib/flash";
import { resolvePostAuthDestination } from "@/lib/post-auth";

/**
 * Single gate after Clerk sign-in / sign-up.
 * Path A → /sessions (invite joined, onboarding marked complete)
 * Path B → /onboarding (personal org created, onboarding incomplete)
 * Returning → /sessions
 */
export default async function PostAuthPage() {
  await auth.protect();

  const destination = await resolvePostAuthDestination();
  if (destination.expiredInviteFlash) {
    await setFlash({
      kind: "invite_expired",
      orgName: destination.expiredInviteFlash.orgName,
    });
  }
  redirect(destination.href);
}
