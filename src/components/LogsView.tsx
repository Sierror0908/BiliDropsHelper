import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Copy, Search, Trash2 } from "lucide-react";
import { useLogs } from "../store/appStore";
import type { AccountSummary } from "../types";
import { ConfirmModal } from "./ConfirmModal";
import type { NotifyFn } from "./Toaster";

interface LogsViewProps {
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

const PIN_THRESHOLD = 48;
const ROW_HEIGHT = 28;
const OVERSCAN = 12;

export const LogsView: React.FC<LogsViewProps> = ({ accounts, onClear, onNotify }) => {
  const logs = useLogs();
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [keyword, setKeyword] = useState("");
  const deferredKeyword = useDeferredValue(keyword);
  const [pinned, setPinned] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(600);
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

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const sync = () => setViewportH(el.clientHeight || 600);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (pinned) {
      el.scrollTop = el.scrollHeight;
      setScrollTop(el.scrollTop);
    } else if (el.scrollHeight <= el.clientHeight + PIN_THRESHOLD) {
      setPinned(true);
    }
  }, [filtered, pinned]);

  useEffect(() => {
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
    setScrollTop(el.scrollTop);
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
      onNotify(`已复制 ${filtered.length} 条日志`);
    } catch (err) {
      onNotify(`复制失败: ${err}`, "error");
    }
  };

  const totalHeight = filtered.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIdx = Math.min(
    filtered.length,
    Math.ceil((scrollTop + viewportH) / ROW_HEIGHT) + OVERSCAN
  );
  const visibleSlice = filtered.slice(startIdx, endIdx);

  return (
    <div className="flex h-full flex-col">
      {/* Consistent 56px Page Header */}
      <header className="surface-header flex h-14 shrink-0 items-center justify-between gap-3 px-6">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[16px] font-semibold tracking-tight text-ink">日志</h1>
          <span className="rounded-full border border-soft bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[12px] tabular-nums text-muted">
            {filtered.length}/{logs.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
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
        </div>
      </header>

      {/* Filter bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-soft bg-[var(--bg-canvas)] px-6 py-2.5">
        <div className="relative w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="搜索日志"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="过滤关键词…"
            className="surface-input h-8 w-full rounded-lg pl-8 pr-3 text-[12.5px]"
          />
        </div>

        <select
          aria-label="按账号筛选"
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          className="surface-input h-8 rounded-lg px-2.5 text-[12.5px]"
        >
          <option value="all">全部账号</option>
          <option value="system">仅系统</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>

        <div
          className="flex items-center rounded-lg border border-soft bg-[var(--bg-surface)] p-0.5 text-[12.5px]"
          role="group"
          aria-label="按级别筛选"
        >
          {LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              aria-pressed={levelFilter === lvl}
              onClick={() => setLevelFilter(lvl)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                levelFilter === lvl
                  ? "bg-[var(--bg-hover)] text-ink"
                  : "text-muted hover:text-ink"
              }`}
            >
              {LEVEL_LABEL[lvl]}
              <span
                className={`font-mono text-[11.5px] tabular-nums ${
                  lvl === "error" && counts.error > 0
                    ? "text-rose-500"
                    : lvl === "warn" && counts.warn > 0
                    ? "text-amber-500"
                    : "opacity-75"
                }`}
              >
                {counts[lvl]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Elevated Log Card Stream */}
      <div className="min-h-0 flex-1 p-5 pt-4">
        <div className="card relative h-full overflow-hidden">
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="absolute inset-0 overflow-y-auto px-3 py-2 font-mono text-[12.5px]"
            role="log"
            aria-live="off"
          >
            {filtered.length === 0 ? (
              <div className="flex h-full items-center justify-center font-sans text-[13px] text-muted">
                {logs.length === 0 ? "暂无日志" : "无匹配记录"}
              </div>
            ) : (
              <div style={{ height: totalHeight, position: "relative" }}>
                <div
                  style={{
                    position: "absolute",
                    top: startIdx * ROW_HEIGHT,
                    left: 0,
                    right: 0,
                  }}
                >
                  {visibleSlice.map((entry) => (
                    <div
                      key={entry.id}
                      style={{ height: ROW_HEIGHT }}
                      className={`flex items-center gap-3 rounded-md px-2.5 hover:bg-[var(--bg-hover)]/75 ${
                        entry.level === "error"
                          ? "bg-rose-500/[0.08]"
                          : entry.level === "warn"
                          ? "bg-amber-500/[0.05]"
                          : ""
                      }`}
                    >
                      <span className="w-[62px] shrink-0 text-[11.5px] tabular-nums text-muted">
                        {entry.timestamp}
                      </span>
                      <span
                        className={`w-11 shrink-0 text-[11px] font-semibold uppercase ${
                          entry.level === "error"
                            ? "text-rose-500"
                            : entry.level === "warn"
                            ? "text-amber-500"
                            : "text-muted"
                        }`}
                      >
                        {entry.level}
                      </span>
                      <span className="w-16 shrink-0 truncate font-sans text-[12px] font-medium text-sub">
                        {entry.accountLabel ?? "系统"}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-ink" title={entry.message}>
                        {entry.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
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
              className="btn btn-secondary btn-sm absolute bottom-3.5 right-4 shadow-[var(--shadow-pop)]"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              最新
            </button>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmClear}
        title="清空全部日志？"
        description="将清除当前内存中的所有运行日志。"
        confirmLabel="清空"
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          setConfirmClear(false);
          await onClear();
        }}
      />
    </div>
  );
};
