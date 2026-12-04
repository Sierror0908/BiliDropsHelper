import React from "react";
import { CloudDownload, Download } from "lucide-react";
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

/**
 * Lightweight, safe renderer for GitHub Release markdown notes (headings + bullets + paragraphs).
 */
const ReleaseNotesBody: React.FC<{ notes: string }> = ({ notes }) => {
  const lines = notes.split(/\r?\n/);
  return (
    <div className="surface-subtle max-h-64 space-y-1.5 overflow-y-auto rounded-lg border border-soft px-4 py-3 text-[13px] leading-relaxed text-sub">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
        if (headingMatch) {
          return (
            <div key={idx} className="pt-1 text-[13px] font-semibold text-ink first:pt-0">
              {headingMatch[1]}
            </div>
          );
        }
        const bulletMatch = line.match(/^[-*]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--text-muted)]" />
              <span className="min-w-0 flex-1 break-words">{bulletMatch[1]}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="break-words">
            {line}
          </p>
        );
      })}
    </div>
  );
};

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  update,
  onClose,
  onIgnoreVersion,
  onNotify,
}) => {
  if (!update) return null;

  const sizeLabel = formatBytes(update.assetSizeBytes);
  const published = update.publishedAt ? new Date(update.publishedAt) : null;
  const dateLabel =
    published && !Number.isNaN(published.getTime())
      ? published.toLocaleDateString("zh-CN")
      : null;

  const domesticUrl = update.domesticDownloadUrl || DOMESTIC_DOWNLOAD_URL;
  const domesticPwd = update.domesticDownloadPassword || DOMESTIC_DOWNLOAD_PASSWORD;

  const openDomestic = async () => {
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
      onNotify?.(`打开失败：${err}`, "error");
    }
  };

  const openDirect = async () => {
    try {
      await api.openExternalUrl(update.downloadUrl || update.releaseUrl);
    } catch (err) {
      onNotify?.(`打开失败：${err}`, "error");
    }
  };

  const subtitleParts = [
    `v${update.currentVersion} → v${update.latestVersion}`,
    sizeLabel,
    dateLabel,
  ].filter(Boolean);

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="md"
      title={`发现新版本 v${update.latestVersion}`}
      subtitle={<span className="font-mono tabular-nums">{subtitleParts.join(" · ")}</span>}
      bodyClassName="p-5"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onIgnoreVersion(update.latestVersion);
              onClose();
            }}
            className="cursor-pointer text-[12.5px] text-muted transition hover:text-ink"
          >
            忽略此版本
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void openDirect()}
              className="btn btn-secondary btn-sm"
            >
              <Download className="h-3.5 w-3.5" />
              GitHub 直链下载
            </button>
            <button
              type="button"
              onClick={() => void openDomestic()}
              className="btn btn-brand btn-sm"
            >
              <CloudDownload className="h-3.5 w-3.5" />
              蓝奏云下载（密码 {domesticPwd}）
            </button>
          </div>
        </>
      }
    >
      {update.releaseNotes ? (
        <ReleaseNotesBody notes={update.releaseNotes} />
      ) : (
        <p className="py-4 text-center text-[13px] text-muted">暂无更新说明</p>
      )}
    </Modal>
  );
};
