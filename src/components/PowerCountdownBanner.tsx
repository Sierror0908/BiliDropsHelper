import React from "react";
import { Power, XCircle } from "lucide-react";
import type { PowerCountdownState } from "../types";

interface Props {
  countdown: PowerCountdownState | null;
  onCancel: () => void;
}

export const PowerCountdownBanner: React.FC<Props> = ({ countdown, onCancel }) => {
  if (!countdown || !countdown.active) return null;

  return (
    <div className="flex items-center justify-between gap-4 border-b border-amber-500/40 bg-amber-500/15 px-6 py-3 text-sm">
      <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-200">
        <Power className="h-4 w-4 shrink-0 animate-pulse text-amber-500" />
        <span className="font-semibold">{countdown.reason}</span>
        <span className="rounded-lg bg-amber-500/20 px-2.5 py-0.5 font-mono text-sm font-bold tabular-nums">
          {countdown.remainingSeconds}s
        </span>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-600 cursor-pointer"
      >
        <XCircle className="h-4 w-4" />
        立即取消
      </button>
    </div>
  );
};
