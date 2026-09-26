import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/**
 * Public marketing/help routes — no session required.
 * Auth for app surfaces stays on layouts/resources (auth.protect), not here.
 * Only /help/roles is listed as the explicit Part 2 public addition.
 */
const isPublicRoute = createRouteMatcher(["/help/roles(.*)"]);

export default clerkMiddleware(async (_auth, request) => {
  if (isPublicRoute(request)) {
    return;
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
