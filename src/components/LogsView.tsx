import React, { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Search, Trash2 } from "lucide-react";
import type { AccountSummary, LogEntry } from "../types";

interface LogsViewProps {
  logs: LogEntry[];
  accounts: AccountSummary[];
  onClear: () => void;
  onNotify: (msg: string) => void;
}

export const LogsView: React.FC<LogsViewProps> = ({
  logs,
  accounts,
  onClear,
  onNotify,
}) => {
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [keyword, setKeyword] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== "all" && entry.level !== levelFilter) return false;
      if (accountFilter !== "all") {
        if (accountFilter === "system" && entry.accountId !== null) return false;
        if (accountFilter !== "system" && entry.accountId !== accountFilter)
          return false;
      }
      if (q) {
        const hay = `${entry.accountLabel ?? ""} ${entry.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, levelFilter, accountFilter, keyword]);

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [filtered.length, autoScroll]);

  const handleCopy = async () => {
    const text = filtered
      .map(
        (l) =>
          `${l.timestamp} [${l.level.toUpperCase()}]${
            l.accountLabel ? ` [${l.accountLabel}]` : ""
          } ${l.message}`
      )
      .join("\n");
    await navigator.clipboard.writeText(text);
    onNotify(`已复制 ${filtered.length} 条日志到剪贴板`);
  };

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-ink">
            运行日志
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            实时查看各账号心跳、任务同步与领奖记录
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索日志..."
              className="surface-input rounded-xl py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="surface-input rounded-xl px-3 py-2 text-sm"
          >
            <option value="all">全部账号</option>
            <option value="system">仅系统日志</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>

          <div className="surface-card flex rounded-xl p-0.5 text-xs">
            {(["all", "info", "warn", "error"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`rounded-lg px-2.5 py-1.5 font-semibold uppercase transition cursor-pointer ${
                  levelFilter === lvl
                    ? "bg-pink-500 text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                {lvl === "all" ? "全部" : lvl}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-sm text-sub cursor-pointer">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="accent-pink-500"
            />
            自动滚动
          </label>

          <button
            type="button"
            onClick={handleCopy}
            className="surface-card inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-sub hover:text-ink cursor-pointer"
          >
            <Copy className="h-4 w-4" />
            复制
          </button>
          <button
            type="button"
            onClick={onClear}
            className="surface-card inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
            清空
          </button>
        </div>
      </div>

      <div className="surface-card flex-1 overflow-y-auto rounded-2xl p-4 font-mono text-[13px] leading-relaxed">
        {filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">
            暂无匹配日志
          </div>
        ) : (
          filtered.map((entry) => (
            <div
              key={entry.id}
              className="flex items-baseline gap-2.5 rounded-lg px-2 py-1 hover:bg-slate-500/8"
            >
              <span className="shrink-0 text-xs text-muted tabular-nums">
                {entry.timestamp}
              </span>
              <span
                className={`w-12 shrink-0 text-xs font-bold uppercase ${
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
                <span className="shrink-0 rounded-md bg-pink-500/12 px-2 py-0.5 text-xs font-semibold text-pink-600 dark:text-pink-300">
                  {entry.accountLabel}
                </span>
              )}
              <span className="break-all text-ink">{entry.message}</span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
};
