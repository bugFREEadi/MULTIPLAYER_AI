import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  clerkOnboardingIncomplete,
  skipsOnboardingGate,
} from "@/lib/onboarding-gate";

/**
 * Public marketing/help routes — no session required.
 * Auth for app surfaces stays on layouts/resources (auth.protect), not here.
 * Only /help/roles is listed as the explicit Part 2 public addition.
 *
 * Incomplete onboarding: any other signed-in page redirects to /onboarding,
 * which reads users.onboarding_step. /onboarding and /post-auth are excluded
 * so those two cannot loop. /api, /sign-in, and /sign-up stay open so the
 * onboarding steps and Clerk can still run.
 *
 * This file is the Next.js 16 proxy (formerly middleware). Proxy runs on
 * Node.js, so the onboarding check can read Postgres. The old middleware.ts
 * file ran on the Edge runtime and cannot open a database connection.
 */
const isPublicRoute = createRouteMatcher(["/help/roles(.*)"]);

export const proxy = clerkMiddleware(async (auth, request) => {
  if (isPublicRoute(request)) {
    return;
  }

  const { pathname } = request.nextUrl;
  if (skipsOnboardingGate(pathname)) {
    return;
  }

  const { userId } = await auth();
  if (!userId) {
    return;
  }

  if (await clerkOnboardingIncomplete(userId)) {
    const url = request.nextUrl.clone();
    url.pathname = "/onboarding";
    url.search = "";
    return NextResponse.redirect(url);
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
