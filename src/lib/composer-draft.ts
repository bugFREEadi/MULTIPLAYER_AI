/**
 * One unsent composer draft per signed-in user per session.
 * Browser-only. Never a session event, and never shared with anyone else.
 */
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
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    /* private mode or a full quota */
  }
}
