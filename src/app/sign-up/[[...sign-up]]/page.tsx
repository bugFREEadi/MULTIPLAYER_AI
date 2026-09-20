import { SignUp } from "@clerk/nextjs";
import Link from "next/link";
import { safeAppRedirectPath } from "@/lib/safe-redirect";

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
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-6">
        <h1 className="text-2xl font-semibold">Sign up unavailable</h1>
        <p className="text-neutral-600">
          Add real Clerk keys to <code>.env.local</code>, restart{" "}
          <code>npm run dev</code>, then reload this page.
        </p>
        <Link href="/" className="text-sm underline">
          ← Home
        </Link>
      </main>
    );
  }

  const params = await searchParams;
  const forceRedirectUrl =
    safeAppRedirectPath(params.redirect_url) ?? "/post-auth";

  const signInUrl =
    forceRedirectUrl !== "/post-auth"
      ? `/sign-in?redirect_url=${encodeURIComponent(forceRedirectUrl)}`
      : "/sign-in";

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <SignUp
        forceRedirectUrl={forceRedirectUrl}
        fallbackRedirectUrl="/post-auth"
        signInUrl={signInUrl}
        appearance={{
          elements: {
            rootBox: "mx-auto",
          },
        }}
      />
    </main>
  );
}
