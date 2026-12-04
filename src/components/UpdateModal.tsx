import React from "react";
import { ArrowRight, Download, ExternalLink, Sparkles } from "lucide-react";
import { api } from "../api";
import type { UpdateCheckResult } from "../types";
import { Modal } from "./ui";

interface UpdateModalProps {
  open: boolean;
  update: UpdateCheckResult | null;
  onClose: () => void;
  onIgnoreVersion: (version: string) => void;
}

function formatBytes(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  update,
  onClose,
  onIgnoreVersion,
}) => {
  if (!update) return null;

  const sizeLabel = formatBytes(update.assetSizeBytes);
  const published = update.publishedAt ? new Date(update.publishedAt) : null;
  const dateLabel =
    published && !Number.isNaN(published.getTime())
      ? published.toLocaleDateString("zh-CN")
      : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="md"
      title="发现新版本"
      subtitle={update.releaseName || undefined}
      icon={<Sparkles className="h-5 w-5 shrink-0 text-pink-500" />}
      bodyClassName="p-5 space-y-4"
      footer={
        <>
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
              onClick={() => api.openExternalUrl(update.releaseUrl).catch(() => {})}
              className="btn btn-secondary"
            >
              <ExternalLink className="h-4 w-4" />
              发布页
            </button>
            <button
              type="button"
              onClick={() =>
                api.openExternalUrl(update.downloadUrl || update.releaseUrl).catch(() => {})
              }
              className="btn btn-primary"
            >
              <Download className="h-4 w-4" />
              直接下载新版
            </button>
          </div>
        </>
      }
    >
      <div className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
        <div className="flex items-center gap-2 font-mono text-sm">
          <span className="rounded-lg bg-slate-500/15 px-2.5 py-1 font-semibold text-sub">
            v{update.currentVersion}
          </span>
          <ArrowRight className="h-4 w-4 text-muted" />
          <span className="bg-brand-gradient rounded-lg px-2.5 py-1 font-bold text-white">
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
          <div className="surface-subtle max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl p-4 text-sm leading-relaxed text-sub">
            {update.releaseNotes}
          </div>
        </div>
      )}
    </Modal>
  );
};
