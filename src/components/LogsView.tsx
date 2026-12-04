import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Copy, Search, Trash2 } from "lucide-react";
import type { AccountSummary, LogEntry } from "../types";
import { ConfirmModal } from "./ConfirmModal";
import type { NotifyFn } from "./Toaster";
import { PageHeader } from "./ui";

interface LogsViewProps {
  logs: LogEntry[];
  accounts: AccountSummary[];
  onClear: () => Promise<void>;
  onNotify: NotifyFn;
}

const LEVELS = ["all", "info", "warn", "error"] as const;
type LevelFilter = (typeof LEVELS)[number];
const LEVEL_LABEL: Record<LevelFilter, string> = {
  all: "全部",
  info: "信息",
  warn: "警告",
  error: "错误",
};

/** Distance from the bottom (px) within which the view counts as "pinned". */
const PIN_THRESHOLD = 48;

export const LogsView: React.FC<LogsViewProps> = ({ logs, accounts, onClear, onNotify }) => {
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [keyword, setKeyword] = useState("");
  const deferredKeyword = useDeferredValue(keyword);
  const [pinned, setPinned] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const counts = useMemo(() => {
    const c = { all: logs.length, info: 0, warn: 0, error: 0 };
    for (const l of logs) {
      if (l.level === "info" || l.level === "warn" || l.level === "error") c[l.level] += 1;
    }
    return c;
  }, [logs]);

  const filtered = useMemo(() => {
    const q = deferredKeyword.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== "all" && entry.level !== levelFilter) return false;
      if (accountFilter === "system" && entry.accountId !== null) return false;
      if (accountFilter !== "all" && accountFilter !== "system" && entry.accountId !== accountFilter)
        return false;
      if (q) {
        const hay = `${entry.accountLabel ?? ""} ${entry.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, levelFilter, accountFilter, deferredKeyword]);

  // Follow new lines only while the user is at the bottom; scrolling up pauses it.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && pinned) el.scrollTop = el.scrollHeight;
  }, [filtered, pinned]);

  useEffect(() => {
    // Reset accountFilter if that account got removed.
    if (
      accountFilter !== "all" &&
      accountFilter !== "system" &&
      !accounts.some((a) => a.id === accountFilter)
    ) {
      setAccountFilter("all");
    }
  }, [accounts, accountFilter]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < PIN_THRESHOLD;
    if (atBottom !== pinned) setPinned(atBottom);
  };

  const handleCopy = async () => {
    const text = filtered
      .map(
        (l) =>
          `${l.timestamp} [${l.level.toUpperCase()}]${l.accountLabel ? ` [${l.accountLabel}]` : ""} ${l.message}`
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`已复制 ${filtered.length} 条日志到剪贴板`);
    } catch (err) {
      onNotify(`复制失败: ${err}`, "error");
    }
  };

  return (
    <div className="flex h-full min-h-[420px] flex-col gap-4">
      <PageHeader
        title="运行日志"
        subtitle={`实时查看各账号心跳、任务同步与领奖记录 · 共 ${logs.length} 条`}
        actions={
          <>
            <button
              type="button"
              onClick={handleCopy}
              disabled={filtered.length === 0}
              className="btn btn-secondary btn-sm"
            >
              <Copy className="h-3.5 w-3.5" />
              复制
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={logs.length === 0}
              className="btn btn-soft-danger btn-sm"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="搜索日志"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索日志..."
            className="surface-input h-9 w-full rounded-lg pl-9 pr-3 text-sm"
          />
        </div>

        <select
          aria-label="按账号筛选"
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          className="surface-input h-9 rounded-lg px-3 text-sm"
        >
          <option value="all">全部账号</option>
          <option value="system">仅系统日志</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>

        <div className="surface-card flex rounded-lg p-0.5 text-xs" role="group" aria-label="按级别筛选">
          {LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              aria-pressed={levelFilter === lvl}
              onClick={() => setLevelFilter(lvl)}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 font-semibold transition cursor-pointer ${
                levelFilter === lvl ? "bg-pink-500 text-white" : "text-muted hover:text-ink"
              }`}
            >
              {LEVEL_LABEL[lvl]}
              <span
                className={`tabular-nums ${
                  levelFilter === lvl
                    ? "text-white/80"
                    : lvl === "error" && counts.error > 0
                    ? "text-rose-500"
                    : lvl === "warn" && counts.warn > 0
                    ? "text-amber-500"
                    : ""
                }`}
              >
                {counts[lvl]}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="card absolute inset-0 overflow-y-auto p-2 font-mono text-[12.5px] leading-relaxed"
          role="log"
          aria-live="off"
        >
          {filtered.length === 0 ? (
            <div className="flex h-full items-center justify-center font-sans text-sm text-muted">
              {logs.length === 0 ? "暂无日志" : "暂无匹配日志"}
            </div>
          ) : (
            filtered.map((entry) => (
              <div
                key={entry.id}
                className={`flex items-baseline gap-2.5 rounded-md px-2 py-0.5 hover:bg-[var(--bg-hover)] ${
                  entry.level === "error" ? "bg-rose-500/[0.05]" : ""
                }`}
              >
                <span className="shrink-0 text-[11px] text-muted tabular-nums">{entry.timestamp}</span>
                <span
                  className={`w-11 shrink-0 text-[11px] font-bold uppercase ${
                    entry.level === "error"
                      ? "text-rose-500"
                      : entry.level === "warn"
                      ? "text-amber-500"
                      : "text-sky-500"
                  }`}
                >
                  {entry.level}
                </span>
                {entry.accountLabel && (
                  <span className="max-w-[10rem] shrink-0 truncate rounded bg-pink-500/10 px-1.5 text-[11px] font-semibold text-pink-600 dark:text-pink-300">
                    {entry.accountLabel}
                  </span>
                )}
                <span className="min-w-0 break-all text-ink">{entry.message}</span>
              </div>
            ))
          )}
        </div>

        {!pinned && filtered.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setPinned(true);
              const el = scrollRef.current;
              if (el) el.scrollTop = el.scrollHeight;
            }}
            className="btn btn-secondary btn-sm absolute bottom-3 right-4 shadow-[var(--shadow-pop)]"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            回到最新
          </button>
        )}
      </div>

      <ConfirmModal
        open={confirmClear}
        title="清空运行日志？"
        description="将清空当前保存的全部运行日志，此操作不可撤销。"
        confirmLabel="清空日志"
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          setConfirmClear(false);
          await onClear();
        }}
      />
    </div>
  );
};
