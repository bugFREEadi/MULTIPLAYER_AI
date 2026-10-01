"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

type ToastItem = {
  id: number;
  message: string;
  tone: "default" | "error";
};

type ToastApi = {
  toast: (message: string, opts?: { tone?: "default" | "error" }) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

let idSeq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback(
    (message: string, opts?: { tone?: "default" | "error" }) => {
      const id = ++idSeq;
      setItems((prev) => [
        ...prev,
        { id, message, tone: opts?.tone ?? "default" },
      ]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const api = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        data-testid="app-toaster"
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex max-w-sm flex-col gap-2"
        aria-live="polite"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              "pointer-events-auto rounded-[6px] border px-3.5 py-2.5 text-[13px] shadow-md",
              t.tone === "error"
                ? "border-red-200 bg-red-50 text-red-900"
                : "border-[#E6E2D9] bg-[#FBFAF7] text-[#141414]"
            )}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: (message) => {
        try {
          sessionStorage.setItem(
            "mp_toast",
            JSON.stringify({ message, t: Date.now() })
          );
        } catch {
          /* ignore */
        }
      },
    };
  }
  return ctx;
}
