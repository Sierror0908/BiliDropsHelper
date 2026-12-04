import React from "react";
import { CloudDownload, Download, X } from "lucide-react";
import { api } from "../api";
import { DOMESTIC_DOWNLOAD_PASSWORD, DOMESTIC_DOWNLOAD_URL } from "../constants";
import type { UpdateCheckResult } from "../types";
import type { NotifyFn } from "./Toaster";

export const UpdateBanner: React.FC<{
  update: UpdateCheckResult;
  onOpenDetails: () => void;
  onDismiss: () => void;
  onNotify?: NotifyFn;
}> = ({ update, onOpenDetails, onDismiss, onNotify }) => {
  const domesticUrl = update.domesticDownloadUrl || DOMESTIC_DOWNLOAD_URL;
  const domesticPwd = update.domesticDownloadPassword || DOMESTIC_DOWNLOAD_PASSWORD;

  const handleOpenDomestic = async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(domesticPwd);
      copied = true;
    } catch {
      // ignore
    }
    try {
      await api.openExternalUrl(domesticUrl);
      onNotify?.(
        copied
          ? `已复制提取码 ${domesticPwd}，正在打开蓝奏云`
          : `正在打开蓝奏云（密码 ${domesticPwd}）`
      );
    } catch (err) {
      onNotify?.(`打开失败：${err}（${domesticUrl}，密码 ${domesticPwd}）`, "error");
    }
  };

  const handleOpenGithub = async () => {
    try {
      await api.openExternalUrl(update.downloadUrl || update.releaseUrl);
    } catch (err) {
      onNotify?.(`打开失败：${err}`, "error");
    }
  };

  return (
    <div className="surface-subtle flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-soft px-5 py-1.5 text-xs">
      <div className="flex min-w-0 items-center gap-2 text-ink">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#fb7299]" />
        <span className="truncate">
          新版本 <strong className="font-mono font-semibold">v{update.latestVersion}</strong>
          <span className="ml-1.5 text-muted">当前 v{update.currentVersion}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={onOpenDetails} className="btn btn-ghost btn-sm !h-6">
          更新日志
        </button>
        <button
          type="button"
          onClick={() => void handleOpenDomestic()}
          className="btn btn-primary btn-sm !h-6"
        >
          <CloudDownload className="h-3 w-3" />
          蓝奏云 · 密码 {domesticPwd}
        </button>
        <button
          type="button"
          onClick={() => void handleOpenGithub()}
          className="btn btn-secondary btn-sm !h-6"
        >
          <Download className="h-3 w-3" />
          GitHub
        </button>
        <button
          type="button"
          aria-label="关闭更新提示"
          onClick={onDismiss}
          className="btn btn-ghost btn-sm !h-6 !px-1"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
