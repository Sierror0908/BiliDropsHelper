import React from "react";
import { ArrowRight, X } from "lucide-react";
import type { UpdateCheckResult } from "../types";

export const UpdateBanner: React.FC<{
  update: UpdateCheckResult;
  onOpenDetails: () => void;
  onDismiss: () => void;
}> = ({ update, onOpenDetails, onDismiss }) => (
  <div className="surface-subtle flex items-center justify-between gap-3 border-b border-soft px-6 py-2 text-[12.5px]">
    <button
      type="button"
      onClick={onOpenDetails}
      className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-ink"
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-[#fb7299]" />
      <span className="truncate">
        发现新版本 <strong className="font-mono font-semibold">v{update.latestVersion}</strong>
        <span className="ml-2 font-mono text-[12px] text-muted">当前 v{update.currentVersion}</span>
      </span>
    </button>

    <div className="flex shrink-0 items-center gap-1.5">
      <button type="button" onClick={onOpenDetails} className="btn btn-soft-pink btn-sm !h-7">
        查看更新
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label="关闭更新提示"
        onClick={onDismiss}
        className="btn btn-ghost btn-sm !h-7 !px-1.5"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  </div>
);
