import "server-only";

import { cookies } from "next/headers";

export const FLASH_COOKIE = "mp_flash";

export type FlashPayload = {
  kind: "invite_expired";
  orgName: string;
};

export async function setFlash(payload: FlashPayload): Promise<void> {
  const store = await cookies();
  store.set(FLASH_COOKIE, encodeURIComponent(JSON.stringify(payload)), {
    path: "/",
    maxAge: 180,
    sameSite: "lax",
    httpOnly: true,
  });
}

/** Read and clear one-time flash (Increment 4 expired-invite notice). */
export async function consumeFlash(): Promise<FlashPayload | null> {
  const store = await cookies();
  const raw = store.get(FLASH_COOKIE)?.value;
  if (!raw) return null;
  store.delete(FLASH_COOKIE);
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as FlashPayload;
    if (parsed?.kind === "invite_expired" && typeof parsed.orgName === "string") {
      return parsed;
    }
  } catch {
    // ignore malformed
  }
  return null;
}
