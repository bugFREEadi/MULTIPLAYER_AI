/**
 * Recent items for the command palette. Browser-only, keyed by the signed-in
 * Clerk user id, and storing page paths only (no titles or message text).
 */
export function paletteRecentsKey(clerkUserId: string) {
  return `mp-recent-items:${clerkUserId}`;
}

/** Removes this account's recent items. Called before every sign-out. */
export function clearPaletteRecents(clerkUserId: string | null | undefined) {
  if (!clerkUserId) return;
  try {
    window.localStorage.removeItem(paletteRecentsKey(clerkUserId));
  } catch {
    /* private mode */
  }
}
