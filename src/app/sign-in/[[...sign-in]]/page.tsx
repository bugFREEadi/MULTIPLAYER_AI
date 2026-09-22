import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { AuthAccent, AuthShell, AuthUnavailable } from "@/components/auth/auth-shell";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { safeAppRedirectPath } from "@/lib/safe-redirect";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Multiplayer AI to continue to your sessions.",
};

function hasRealClerkKeys() {
  return (
    Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    Boolean(process.env.CLERK_SECRET_KEY) &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.includes("placeholder") &&
    !process.env.CLERK_SECRET_KEY?.includes("placeholder")
  );
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!hasRealClerkKeys()) {
    return <AuthUnavailable mode="sign-in" />;
  }

  const params = await searchParams;
  const forceRedirectUrl =
    safeAppRedirectPath(params.redirect_url) ?? "/post-auth";

  const signUpUrl =
    forceRedirectUrl !== "/post-auth"
      ? `/sign-up?redirect_url=${encodeURIComponent(forceRedirectUrl)}`
      : "/sign-up";

  return (
    <AuthShell
      eyebrow="Account"
      title={
        <>
          Sign <AuthAccent>in</AuthAccent>
        </>
      }
      lead="Continue to your sessions."
    >
      <SignIn
        forceRedirectUrl={forceRedirectUrl}
        fallbackRedirectUrl="/post-auth"
        signUpUrl={signUpUrl}
        appearance={clerkAppearance}
      />
    </AuthShell>
  );
}
