import React from "react";
import { Download, Sparkles, X } from "lucide-react";
import { api } from "../api";
import type { UpdateCheckResult } from "../types";

export const UpdateBanner: React.FC<{
  update: UpdateCheckResult;
  onOpenDetails: () => void;
  onDismiss: () => void;
}> = ({ update, onOpenDetails, onDismiss }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-pink-400/25 bg-gradient-to-r from-pink-500/10 via-sky-500/8 to-pink-500/10 px-4 py-2 text-sm sm:px-6">
    <div className="flex min-w-0 items-center gap-2 text-ink">
      <Sparkles className="h-4 w-4 shrink-0 text-pink-500" />
      <span className="truncate">
        发现新版本{" "}
        <strong className="font-mono text-pink-600 dark:text-pink-300">
          v{update.latestVersion}
        </strong>
        <span className="ml-1.5 text-xs text-muted">（当前 v{update.currentVersion}）</span>
      </span>
    </div>
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={onOpenDetails} className="btn btn-ghost btn-sm">
        查看更新日志
      </button>
      <button
        type="button"
        onClick={() =>
          api.openExternalUrl(update.downloadUrl || update.releaseUrl).catch(() => {})
        }
        className="btn btn-primary btn-sm"
      >
        <Download className="h-3.5 w-3.5" />
        下载新版
      </button>
      <button
        type="button"
        aria-label="关闭更新提示"
        onClick={onDismiss}
        className="btn btn-ghost btn-sm !px-1.5"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  </div>
);
