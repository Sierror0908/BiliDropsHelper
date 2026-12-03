import React, { useEffect, useState } from "react";
import { Calendar, Check, Loader2, Search, Sparkles, X } from "lucide-react";
import { api } from "../api";
import type { TaskGroupCandidate } from "../types";

interface TaskDiscoveryModalProps {
  open: boolean;
  defaultRoomId: number;
  previewAccountId?: string | null;
  targetDescription: string;
  onClose: () => void;
  onApply: (taskIds: string[]) => void;
}

export const TaskDiscoveryModal: React.FC<TaskDiscoveryModalProps> = ({
  open,
  defaultRoomId,
  previewAccountId,
  targetDescription,
  onClose,
  onApply,
}) => {
  const [roomIdInput, setRoomIdInput] = useState(String(defaultRoomId || 23612045));
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<TaskGroupCandidate[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<Set<number>>(new Set());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (open) {
      const rid = defaultRoomId || 23612045;
      setRoomIdInput(String(rid));
      setGroups([]);
      setSelectedIdx(new Set());
      setErrorMsg(null);
      setSearched(false);
      void runDiscover(rid);
    }
  }, [open, defaultRoomId]);

  const runDiscover = async (ridOverride?: number) => {
    const rid = ridOverride ?? Number(roomIdInput.trim());
    if (!Number.isInteger(rid) || rid <= 0) {
      setErrorMsg("请输入有效的直播间号");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setSearched(true);
    try {
      const found = await api.discoverTasks(rid, previewAccountId);
      setGroups(found);
      const initial = new Set<number>();
      const activeIdx = found.findIndex((g) => g.active);
      if (activeIdx >= 0) {
        initial.add(activeIdx);
      } else if (found.length > 0) {
        initial.add(0);
      }
      setSelectedIdx(initial);
    } catch (err) {
      setErrorMsg(String(err));
      setGroups([]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const toggleGroup = (idx: number) => {
    setSelectedIdx((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const uniqueSelectedIds = Array.from(
    new Set(
      Array.from(selectedIdx).flatMap((idx) => groups[idx]?.taskIds ?? [])
    )
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="surface-card flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-soft px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
              <Sparkles className="h-5 w-5 text-pink-500" />
              自动发现活动掉宝任务
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              直接解析直播间全部日期/分阶段掉宝任务，挂机中也可随时切换
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-slate-500/10 hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search bar */}
        <div className="surface-subtle flex items-center gap-2 border-b border-soft px-5 py-3.5">
          <input
            type="text"
            value={roomIdInput}
            onChange={(e) => setRoomIdInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runDiscover()}
            placeholder="输入活动直播间号，例如 23612045"
            className="surface-input flex-1 rounded-xl px-3.5 py-2 font-mono text-sm"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => runDiscover()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            解析任务
          </button>
        </div>

        {/* Groups */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-sm text-muted">
              <Loader2 className="mb-2.5 h-7 w-7 animate-spin text-pink-500" />
              正在拉取并解析直播间活动页...
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl bg-rose-500/12 p-4 text-sm text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          ) : groups.length === 0 && searched ? (
            <div className="surface-subtle rounded-2xl border border-dashed border-soft p-8 text-center">
              <p className="text-sm font-semibold text-ink">
                未在该直播间检测到掉宝活动任务
              </p>
              <p className="mt-1.5 text-xs text-muted">
                请确认房间号是否为带有掉宝专题的活动直播间，或在主页参数栏直接粘贴 totalv2 链接。
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-sm text-muted">
                <span>
                  共发现 <strong className="text-ink">{groups.length}</strong> 个任务分组（可多选）
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIdx(
                      selectedIdx.size === groups.length
                        ? new Set()
                        : new Set(groups.map((_, i) => i))
                    )
                  }
                  className="font-semibold text-sky-600 hover:underline dark:text-sky-400 cursor-pointer"
                >
                  {selectedIdx.size === groups.length ? "取消全选" : "全选"}
                </button>
              </div>
              {groups.map((g, idx) => {
                const checked = selectedIdx.has(idx);
                return (
                  <div
                    key={`${g.label}-${idx}`}
                    onClick={() => toggleGroup(idx)}
                    className={`rounded-2xl border p-4 transition cursor-pointer ${
                      checked
                        ? "border-pink-500/60 bg-pink-500/10"
                        : "border-soft surface-subtle hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            checked
                              ? "border-pink-500 bg-pink-500 text-white"
                              : "border-slate-400 dark:border-slate-600"
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <Calendar className="h-4 w-4 text-sky-500" />
                        <span className="text-sm font-bold text-ink">
                          {g.label}
                        </span>
                        {g.active && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            当前默认
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-medium text-muted tabular-nums">
                        {g.taskIds.length} 个任务
                      </span>
                    </div>

                    {g.previewNames.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 pl-7">
                        {g.previewNames.map((name, i) => (
                          <span
                            key={i}
                            className="surface-card rounded-lg px-2.5 py-0.5 text-xs font-medium text-sub"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 truncate pl-7 font-mono text-xs text-muted">
                        {g.taskIds.join(", ")}
                      </p>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="surface-subtle flex items-center justify-between border-t border-soft px-5 py-3.5">
          <span className="text-xs text-muted">
            应用到：<strong className="text-ink">{targetDescription}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="surface-card rounded-xl px-4 py-2 text-sm font-medium text-sub hover:text-ink cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={uniqueSelectedIds.length === 0}
              onClick={() => {
                onApply(uniqueSelectedIds);
                onClose();
              }}
              className="rounded-xl bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-40 cursor-pointer"
            >
              应用 ({uniqueSelectedIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
