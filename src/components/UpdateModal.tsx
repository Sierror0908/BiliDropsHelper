import React from "react";
import { ArrowRight, Download, ExternalLink, Sparkles, X } from "lucide-react";
import { api } from "../api";
import type { UpdateCheckResult } from "../types";

interface UpdateModalProps {
  open: boolean;
  update: UpdateCheckResult | null;
  onClose: () => void;
  onIgnoreVersion: (version: string) => void;
}

function formatBytes(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  update,
  onClose,
  onIgnoreVersion,
}) => {
  if (!open || !update) return null;

  const sizeLabel = formatBytes(update.assetSizeBytes);
  const dateLabel = update.publishedAt
    ? new Date(update.publishedAt).toLocaleDateString("zh-CN")
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="surface-card flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-soft px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-pink-500" />
            <h3 className="text-base font-bold text-ink">发现新版本</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-slate-500/10 hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2 font-mono text-sm">
              <span className="rounded-lg bg-slate-500/15 px-2.5 py-1 font-semibold text-sub">
                v{update.currentVersion}
              </span>
              <ArrowRight className="h-4 w-4 text-muted" />
              <span className="rounded-lg bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-2.5 py-1 font-bold text-white">
                v{update.latestVersion}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-muted tabular-nums">
              {sizeLabel && <span>{sizeLabel}</span>}
              {dateLabel && <span>发布于 {dateLabel}</span>}
            </div>
          </div>

          {update.releaseNotes && (
            <div>
              <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                更新日志
              </h4>
              <div className="surface-subtle max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl p-4 text-sm leading-relaxed text-sub">
                {update.releaseNotes}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 border-t border-soft px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              onIgnoreVersion(update.latestVersion);
              onClose();
            }}
            className="text-xs font-medium text-muted transition hover:text-ink cursor-pointer"
          >
            暂不提示此版本
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                api.openExternalUrl(update.releaseUrl).catch(() => {})
              }
              className="surface-card inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-sub hover:text-ink active:scale-95 cursor-pointer"
            >
              <ExternalLink className="h-4 w-4" />
              发布页
            </button>
            <button
              type="button"
              onClick={() => {
                const target = update.downloadUrl || update.releaseUrl;
                api.openExternalUrl(target).catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-95 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              直接下载新版
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
