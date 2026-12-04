import React from "react";
import { Power, XCircle } from "lucide-react";
import type { PowerCountdownState } from "../types";

interface Props {
  countdown: PowerCountdownState | null;
  onCancel: () => void;
}

const ACTION_LABEL: Record<string, string> = {
  stop_mining: "停止挂机",
  shutdown: "关机",
  sleep: "睡眠",
};

export const PowerCountdownBanner: React.FC<Props> = ({ countdown, onCancel }) => {
  if (!countdown || !countdown.active) return null;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-sm sm:px-6"
    >
      <div className="flex min-w-0 items-center gap-2.5 text-amber-900 dark:text-amber-200">
        <Power className="h-4 w-4 shrink-0 animate-pulse text-amber-500" />
        <span className="truncate font-semibold">{countdown.reason}</span>
        <span className="shrink-0 rounded-md bg-amber-500/20 px-2 py-0.5 font-mono text-sm font-bold tabular-nums">
          {countdown.remainingSeconds}s 后{ACTION_LABEL[countdown.action] ?? "执行"}
        </span>
      </div>
      <button type="button" onClick={onCancel} className="btn btn-danger btn-sm">
        <XCircle className="h-4 w-4" />
        立即取消
      </button>
    </div>
  );
};
