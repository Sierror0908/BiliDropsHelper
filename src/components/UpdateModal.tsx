import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CloudDownload,
  Copy,
  Download,
  ExternalLink,
  Github,
} from "lucide-react";
import { api } from "../api";
import { DOMESTIC_DOWNLOAD_PASSWORD, DOMESTIC_DOWNLOAD_URL } from "../constants";
import type { UpdateCheckResult } from "../types";
import type { NotifyFn } from "./Toaster";
import { Modal } from "./ui";

interface UpdateModalProps {
  open: boolean;
  update: UpdateCheckResult | null;
  onClose: () => void;
  onIgnoreVersion: (version: string) => void;
  onNotify?: NotifyFn;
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
  onNotify,
}) => {
  const [copiedPwd, setCopiedPwd] = useState(false);

  useEffect(() => {
    if (!open) setCopiedPwd(false);
  }, [open]);

  if (!update) return null;

  const sizeLabel = formatBytes(update.assetSizeBytes);
  const published = update.publishedAt ? new Date(update.publishedAt) : null;
  const dateLabel =
    published && !Number.isNaN(published.getTime())
      ? published.toLocaleDateString("zh-CN")
      : null;

  const domesticUrl = update.domesticDownloadUrl || DOMESTIC_DOWNLOAD_URL;
  const domesticPwd = update.domesticDownloadPassword || DOMESTIC_DOWNLOAD_PASSWORD;

  const copyPassword = async (silent = false): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(domesticPwd);
      setCopiedPwd(true);
      window.setTimeout(() => setCopiedPwd(false), 2000);
      if (!silent) onNotify?.(`已复制提取码 ${domesticPwd}`);
      return true;
    } catch {
      if (!silent) onNotify?.(`提取码：${domesticPwd}`, "error");
      return false;
    }
  };

  const openDomestic = async () => {
    const copied = await copyPassword(true);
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

  const openUrlSafe = async (url: string) => {
    try {
      await api.openExternalUrl(url);
    } catch (err) {
      onNotify?.(`打开失败：${err}`, "error");
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="md"
      title={`发现新版本 v${update.latestVersion}`}
      subtitle={
        [sizeLabel, dateLabel ? `发布于 ${dateLabel}` : null].filter(Boolean).join(" · ") ||
        undefined
      }
      bodyClassName="p-5 space-y-4"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onIgnoreVersion(update.latestVersion);
              onClose();
            }}
            className="cursor-pointer text-xs text-muted transition hover:text-ink"
          >
            忽略此版本
          </button>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
            稍后
          </button>
        </>
      }
    >
      {/* Version diff */}
      <div className="flex items-center gap-2 font-mono text-xs">
        <span className="surface-subtle rounded px-2 py-0.5 text-muted">
          v{update.currentVersion}
        </span>
        <ArrowRight className="h-3.5 w-3.5 text-muted" />
        <span className="rounded bg-[#fb7299]/14 px-2 py-0.5 font-semibold text-[#fb7299]">
          v{update.latestVersion}
        </span>
      </div>

      {/* Dual download channels (clean flat hairline cards) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col justify-between rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)]/45 p-3.5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <CloudDownload className="h-4 w-4 text-ink" />
                蓝奏云网盘
              </span>
              <span className="text-[11px] font-medium text-sub">国内推荐</span>
            </div>
            <div className="mt-2.5 flex items-center justify-between rounded-md border border-soft bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs">
              <span className="text-muted">
                提取密码 <strong className="param-val ml-1">{domesticPwd}</strong>
              </span>
              <button
                type="button"
                onClick={() => void copyPassword(false)}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-sub hover:text-ink"
              >
                {copiedPwd ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    复制
                  </>
                )}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void openDomestic()}
            className="btn btn-brand btn-sm mt-3 w-full"
          >
            复制密码并打开
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-soft bg-[var(--bg-subtle)]/45 p-3.5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Github className="h-4 w-4 text-muted" />
                GitHub Releases
              </span>
              <span className="text-[11px] text-muted">官方源</span>
            </div>
            {update.assetName && (
              <p className="mt-2.5 truncate font-mono text-[11px] text-muted">
                {update.assetName}
              </p>
            )}
          </div>

          <div className="mt-3 flex gap-1.5">
            <button
              type="button"
              onClick={() => void openUrlSafe(update.downloadUrl || update.releaseUrl)}
              className="btn btn-secondary btn-sm flex-1"
            >
              <Download className="h-3.5 w-3.5" />
              直链下载
            </button>
            <button
              type="button"
              onClick={() => void openUrlSafe(update.releaseUrl)}
              aria-label="打开 GitHub 发布页"
              className="btn btn-secondary btn-sm !px-2"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Release notes */}
      {update.releaseNotes && (
        <div className="surface-subtle max-h-52 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-soft p-3.5 text-xs leading-relaxed text-sub">
          {update.releaseNotes}
        </div>
      )}
    </Modal>
  );
};
