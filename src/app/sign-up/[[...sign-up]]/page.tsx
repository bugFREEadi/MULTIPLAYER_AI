import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";
import { AuthAccent, AuthShell, AuthUnavailable } from "@/components/auth/auth-shell";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { safeAppRedirectPath } from "@/lib/safe-redirect";

export const metadata: Metadata = {
  title: "Sign up",
  description: "Create a Multiplayer AI account to run shared AI work sessions.",
};

function hasRealClerkKeys() {
  return (
    Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    Boolean(process.env.CLERK_SECRET_KEY) &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.includes("placeholder") &&
    !process.env.CLERK_SECRET_KEY?.includes("placeholder")
  );
}

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!hasRealClerkKeys()) {
    return <AuthUnavailable mode="sign-up" />;
  }

  const params = await searchParams;
  const forceRedirectUrl =
    safeAppRedirectPath(params.redirect_url) ?? "/post-auth";

  const signInUrl =
    forceRedirectUrl !== "/post-auth"
      ? `/sign-in?redirect_url=${encodeURIComponent(forceRedirectUrl)}`
      : "/sign-in";

  return (
    <AuthShell
      eyebrow="Account"
      title={
        <>
          Create your <AuthAccent>account</AuthAccent>
        </>
      }
      lead="Join Multiplayer AI to run shared AI work sessions."
    >
      <SignUp
        forceRedirectUrl={forceRedirectUrl}
        fallbackRedirectUrl="/post-auth"
        signInUrl={signInUrl}
        appearance={clerkAppearance}
      />
    </AuthShell>
  );
}
