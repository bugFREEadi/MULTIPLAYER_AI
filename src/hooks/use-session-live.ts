"use client";

import { useEffect, useRef } from "react";
import type { LiveSessionEventPayload } from "@/lib/realtime-types";

type Options = {
  /** Extra headers (e.g. x-dev-clerk-id for harnesses). Clerk cookie auth needs none. */
  headers?: Record<string, string>;
  /** Fired when the SSE stream sends `ready` (initial connect or reconnect). */
  onReady?: () => void;
  /** Fired when the stream drops, before the reconnect wait. */
  onDisconnect?: () => void;
  /** Fired when membership is revoked mid-stream (removed from org). */
  onAccessRevoked?: (payload: {
    reason?: string;
    org_name?: string;
  }) => void;
};

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const t = setTimeout(() => resolve(), ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Late-join live channel: call only AFTER history was loaded via GET /events.
 * Uses fetch (not EventSource) so Clerk cookies + optional headers work.
 * Auto-reconnects with exponential backoff; calls onReady after each connect.
 */
export function useSessionLiveChannel(
  sessionId: string,
  enabled: boolean,
  onSessionEvent: (payload: LiveSessionEventPayload) => void,
  options: Options = {}
) {
  const onEventRef = useRef(onSessionEvent);
  onEventRef.current = onSessionEvent;
  const headersRef = useRef(options.headers);
  headersRef.current = options.headers;
  const onReadyRef = useRef(options.onReady);
  onReadyRef.current = options.onReady;
  const onDisconnectRef = useRef(options.onDisconnect);
  onDisconnectRef.current = options.onDisconnect;
  const onAccessRevokedRef = useRef(options.onAccessRevoked);
  onAccessRevokedRef.current = options.onAccessRevoked;

  useEffect(() => {
    if (!enabled || !sessionId) return;

    const abort = new AbortController();
    const onWorkspace = () => abort.abort();
    window.addEventListener("workspace-changed", onWorkspace);
    let attempt = 0;

    void (async () => {
      while (!abort.signal.aborted) {
        let buffer = "";
        try {
          const res = await fetch(`/api/sessions/${sessionId}/live`, {
            method: "GET",
            headers: {
              Accept: "text/event-stream",
              ...(headersRef.current ?? {}),
            },
            credentials: "include",
            signal: abort.signal,
            cache: "no-store",
          });
          if (!res.ok || !res.body) {
            console.error("[live] subscribe failed", res.status);
            throw new Error(`live ${res.status}`);
          }

          attempt = 0;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();

          let reconnect = false;
          while (!abort.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            for (;;) {
              const sep = buffer.indexOf("\n\n");
              if (sep < 0) break;
              const raw = buffer.slice(0, sep);
              buffer = buffer.slice(sep + 2);

              let dataLine = "";
              let eventName = "message";
              for (const line of raw.split("\n")) {
                if (line.startsWith("event:")) {
                  eventName = line.slice(6).trim();
                } else if (line.startsWith("data:")) {
                  dataLine += line.slice(5).trim();
                }
              }

              if (eventName === "ready") {
                onReadyRef.current?.();
                continue;
              }
              if (eventName === "error") {
                reconnect = true;
                break;
              }
              if (!dataLine || eventName === "ping") {
                continue;
              }
              if (eventName === "access_revoked") {
                try {
                  const parsed = JSON.parse(dataLine) as {
                    reason?: string;
                    org_name?: string;
                  };
                  onAccessRevokedRef.current?.(parsed);
                } catch {
                  onAccessRevokedRef.current?.({});
                }
                abort.abort();
                return;
              }
              if (eventName === "session_event") {
                try {
                  const parsed = JSON.parse(dataLine) as LiveSessionEventPayload;
                  onEventRef.current(parsed);
                } catch (err) {
                  console.error("[live] parse error", err);
                }
              }
            }
            if (reconnect) break;
          }

          if (abort.signal.aborted) return;
          onDisconnectRef.current?.();
          console.warn("[live] stream ended; reconnecting");
        } catch (err) {
          if (abort.signal.aborted || (err as Error).name === "AbortError") return;
          onDisconnectRef.current?.();
          console.error("[live] connection error", err);
        }

        attempt += 1;
        const delay = Math.min(10_000, 500 * 2 ** Math.min(attempt - 1, 4));
        try {
          await sleep(delay, abort.signal);
        } catch {
          return;
        }
      }
    })();

    return () => {
      window.removeEventListener("workspace-changed", onWorkspace);
      abort.abort();
    };
  }, [sessionId, enabled]);
}
