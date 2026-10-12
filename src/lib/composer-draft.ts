/**
 * One unsent composer draft per signed-in user per session.
 * Browser-only. Never a session event, and never shared with anyone else.
 */
export const COMPOSER_DRAFT_LIMIT = 20_000;

export function composerDraftKey(userId: string, sessionId: string) {
  return `mp-composer-draft:${userId}:${sessionId}`;
}

export function readComposerDraft(key: string) {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

export function writeComposerDraft(key: string, value: string) {
  try {
    if (!value) {
      window.localStorage.removeItem(key);
      return;
    }
    const stored =
      value.length > COMPOSER_DRAFT_LIMIT
        ? value.slice(0, COMPOSER_DRAFT_LIMIT)
        : value;
    window.localStorage.setItem(key, stored);
  } catch {
    /* private mode or a full quota */
  }
}

export function clearComposerDraftsForUser(userId: string) {
  const prefix = `mp-composer-draft:${userId}:`;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

/** Drops this account's drafts before Clerk navigates away. */
export async function clearComposerDraftsForSignedInUser() {
  try {
    const res = await fetch("/api/me/workspaces", { cache: "no-store" });
    const data = (await res.json().catch(() => null)) as { userId?: string } | null;
    if (data?.userId) clearComposerDraftsForUser(data.userId);
  } catch {
    /* sign-out still proceeds */
  }
}
