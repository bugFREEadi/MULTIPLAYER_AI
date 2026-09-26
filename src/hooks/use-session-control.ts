"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveSessionEventPayload } from "@/lib/realtime-types";
import type { ControlState } from "@/app/sessions/[id]/session-control-bar";

type Options = {
  /** Extra headers (e.g. x-dev-clerk-id for harnesses). */
  headers?: Record<string, string>;
  enabled?: boolean;
};

/**
 * Single source of truth for session control UI state.
 * Seeded from GET /control; refreshed on control_* live events and visibility.
 */
export function useSessionControl(sessionId: string, options: Options = {}) {
  const enabled = options.enabled ?? true;
  const [control, setControl] = useState<ControlState | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const headersRef = useRef(options.headers);
  headersRef.current = options.headers;

  const loadControl = useCallback(async () => {
    if (!sessionId) return null;
    const res = await fetch(`/api/sessions/${sessionId}/control`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: {
        ...(headersRef.current ?? {}),
      },
    });
    const data = (await res.json().catch(() => null)) as
      | (ControlState & { error?: string })
      | null;
    if (!res.ok) {
      console.warn("[control] load failed", data?.error ?? res.status);
      return null;
    }
    if (data) {
      const next: ControlState = {
        mode: data.mode,
        controller: data.controller,
        pendingRequests: data.pendingRequests ?? [],
        myCooldownUntil: data.myCooldownUntil ?? null,
        myPendingRequestId: data.myPendingRequestId ?? null,
      };
      setControl(next);
      return next;
    }
    return null;
  }, [sessionId]);

  /** Apply API response immediately (actor path). */
  const applyControlResponse = useCallback((next: ControlState | null | undefined) => {
    if (!next) return;
    setControl({
      mode: next.mode,
      controller: next.controller,
      pendingRequests: next.pendingRequests ?? [],
      myCooldownUntil: next.myCooldownUntil ?? null,
      myPendingRequestId: next.myPendingRequestId ?? null,
    });
  }, []);

  /**
   * Reduce a live control_* event into the store.
   * De-dupes by event id; refetches GET /control for authoritative pending/cooldown.
   */
  const onControlLiveEvent = useCallback(
    async (payload: LiveSessionEventPayload) => {
      if (payload.session_id !== sessionId) return;
      const { event } = payload;
      if (!event.eventType.startsWith("control_")) return;
      if (seenEventIdsRef.current.has(event.id)) return;
      seenEventIdsRef.current.add(event.id);
      // Bound memory — keep recent ids only
      if (seenEventIdsRef.current.size > 200) {
        const trimmed = [...seenEventIdsRef.current].slice(-100);
        seenEventIdsRef.current = new Set(trimmed);
      }
      try {
        await loadControl();
      } catch (err) {
        console.error("[control] live refresh failed", err);
      }
    },
    [loadControl, sessionId]
  );

  // Visibility / focus resync (sleeping tabs)
  useEffect(() => {
    if (!enabled || !sessionId) return;
    const resync = () => {
      if (document.visibilityState === "visible") {
        void loadControl();
      }
    };
    const onFocus = () => {
      void loadControl();
    };
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, loadControl, sessionId]);

  // Fallback: while a request is pending, refetch every 5s
  useEffect(() => {
    const hasPending = (control?.pendingRequests.length ?? 0) > 0;
    if (!enabled || !hasPending) return;
    const id = setInterval(() => {
      void loadControl();
    }, 5000);
    return () => clearInterval(id);
  }, [control?.pendingRequests.length, enabled, loadControl]);

  return {
    control,
    setControl,
    loadControl,
    applyControlResponse,
    onControlLiveEvent,
  };
}
