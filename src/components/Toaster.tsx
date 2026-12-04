import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";

export type ToastKind = "info" | "error";
export type NotifyFn = (message: string, kind?: ToastKind) => void;

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const TOAST_MS = 3800;
const ERROR_TOAST_MS = 6000;
const MAX_TOASTS = 4;

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, number>());
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t !== undefined) window.clearTimeout(t);
    timers.current.delete(id);
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const push = useCallback<NotifyFn>(
    (message, kind = "info") => {
      const id = ++seq.current;
      setToasts((prev) => {
        // Collapse identical consecutive messages and clear superseded timers.
        const filtered = prev.filter((t) => {
          if (t.message === message && t.kind === kind) {
            const oldTimer = timers.current.get(t.id);
            if (oldTimer !== undefined) {
              window.clearTimeout(oldTimer);
              timers.current.delete(t.id);
            }
            return false;
          }
          return true;
        });
        return [...filtered.slice(-(MAX_TOASTS - 1)), { id, message, kind }];
      });
      timers.current.set(
        id,
        window.setTimeout(() => dismiss(id), kind === "error" ? ERROR_TOAST_MS : TOAST_MS)
      );
    },
    [dismiss]
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((t) => window.clearTimeout(t));
      map.clear();
    };
  }, []);

  return { toasts, push, dismiss };
}

export const Toaster: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}> = ({ toasts, onDismiss }) => (
  <div
    className="pointer-events-none fixed bottom-5 right-5 z-[60] flex max-w-[min(420px,calc(100vw-2.5rem))] flex-col gap-2"
    aria-live="polite"
  >
    {toasts.map((t) => (
      <div
        key={t.id}
        role={t.kind === "error" ? "alert" : "status"}
        className={`animate-pop pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[var(--bg-surface)] px-3.5 py-3 text-sm font-medium shadow-[var(--shadow-pop)] ${
          t.kind === "error"
            ? "border-rose-500/40 text-rose-700 dark:text-rose-300"
            : "border-soft text-ink"
        }`}
      >
        {t.kind === "error" ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
        )}
        <span className="min-w-0 flex-1 break-words">{t.message}</span>
        <button
          type="button"
          aria-label="关闭提示"
          onClick={() => onDismiss(t.id)}
          className="-mr-1 rounded p-0.5 text-muted hover:text-ink cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    ))}
  </div>
);
