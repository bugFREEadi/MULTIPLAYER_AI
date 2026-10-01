import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { AuthError } from "@/lib/auth-error";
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

  let destination;
  try {
    destination = await resolvePostAuthDestination();
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      redirect("/sign-in");
    }
    throw error;
  }
  if (destination.expiredInviteFlash) {
    await setFlash({
      kind: "invite_expired",
      orgName: destination.expiredInviteFlash.orgName,
    });
  }
  redirect(destination.href);
}
