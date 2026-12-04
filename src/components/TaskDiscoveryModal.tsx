import React, { useCallback, useEffect, useRef, useState } from "react";
import { Calendar, Check, Loader2, Search, Sparkles } from "lucide-react";
import { api } from "../api";
import type { TaskGroupCandidate } from "../types";
import { Modal } from "./ui";

interface TaskDiscoveryModalProps {
  open: boolean;
  defaultRoomId: number;
  previewAccountId?: string | null;
  targetDescription: string;
  onClose: () => void;
  onApply: (taskIds: string[]) => void;
}

const FALLBACK_ROOM_ID = 23612045;

function extractRoomId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  const idx = trimmed.indexOf("live.bilibili.com/");
  if (idx !== -1) {
    candidate = trimmed
      .slice(idx + "live.bilibili.com/".length)
      .replace(/^blanc\//, "")
      .split(/[?#/]/)[0]
      .trim();
  }
  const rid = Number(candidate);
  return Number.isInteger(rid) && rid > 0 ? rid : null;
}

export const TaskDiscoveryModal: React.FC<TaskDiscoveryModalProps> = ({
  open,
  defaultRoomId,
  previewAccountId,
  targetDescription,
  onClose,
  onApply,
}) => {
  const [roomIdInput, setRoomIdInput] = useState(String(defaultRoomId || FALLBACK_ROOM_ID));
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<TaskGroupCandidate[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<Set<number>>(new Set());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  // Only the latest discover request may update state (a slow earlier search must not
  // overwrite a newer one, nor update after the modal closed).
  const reqRef = useRef(0);
  const previewRef = useRef(previewAccountId);
  previewRef.current = previewAccountId;

  const runDiscover = useCallback(async (rawRoomId: string) => {
    const rid = extractRoomId(rawRoomId);
    if (rid === null) {
      setErrorMsg("请输入有效的直播间号或 B 站直播间链接");
      setGroups([]);
      setSearched(true);
      return;
    }
    setRoomIdInput(String(rid));
    const req = ++reqRef.current;
    setLoading(true);
    setErrorMsg(null);
    setSearched(true);
    try {
      const found = await api.discoverTasks(rid, previewRef.current);
      if (req !== reqRef.current) return;
      setGroups(found);
      // Select every discovered task group by default (user can still deselect).
      setSelectedIdx(new Set(found.map((_, i) => i)));
    } catch (err) {
      if (req !== reqRef.current) return;
      setErrorMsg(String(err));
      setGroups([]);
    } finally {
      if (req === reqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      reqRef.current += 1;
      setLoading(false);
      return;
    }
    const rid = String(defaultRoomId || FALLBACK_ROOM_ID);
    setRoomIdInput(rid);
    setGroups([]);
    setSelectedIdx(new Set());
    setErrorMsg(null);
    setSearched(false);
    void runDiscover(rid);
  }, [open, defaultRoomId, runDiscover]);

  const toggleGroup = (idx: number) => {
    setSelectedIdx((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const uniqueSelectedIds = Array.from(
    new Set(Array.from(selectedIdx).flatMap((idx) => groups[idx]?.taskIds ?? []))
  );
  const allSelected = groups.length > 0 && selectedIdx.size === groups.length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="md"
      title="发现掉宝任务"
      subtitle="输入直播间号或链接，自动提取全部任务组"
      icon={<Sparkles className="h-4 w-4 shrink-0 text-[#fb7299]" />}
      bodyClassName=""
      footer={
        <>
          <span className="min-w-0 truncate text-xs text-muted">
            应用到：<strong className="text-ink">{targetDescription}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              取消
            </button>
            <button
              type="button"
              disabled={uniqueSelectedIds.length === 0 || loading}
              onClick={() => {
                onApply(uniqueSelectedIds);
                onClose();
              }}
              className="btn btn-primary"
            >
              应用 ({uniqueSelectedIds.length})
            </button>
          </div>
        </>
      }
    >
      <form
        className="surface-subtle sticky top-0 z-10 flex items-center gap-2 border-b border-soft px-5 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void runDiscover(roomIdInput);
        }}
      >
        <input
          type="text"
          aria-label="活动直播间号"
          value={roomIdInput}
          onChange={(e) => setRoomIdInput(e.target.value)}
          placeholder="输入活动直播间号或粘贴直播间链接，例如 23612045"
          className="surface-input h-9 flex-1 rounded-lg px-3 font-mono text-sm"
        />
        <button type="submit" disabled={loading} className="btn btn-blue">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          解析任务
        </button>
      </form>

      <div className="space-y-3 p-5">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-12 text-sm text-muted">
            <Loader2 className="mb-2.5 h-7 w-7 animate-spin text-pink-500" />
            正在拉取并解析直播间活动页...
          </div>
        ) : errorMsg ? (
          <div role="alert" className="break-all rounded-xl bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        ) : groups.length === 0 && searched ? (
          <div className="surface-subtle rounded-xl border border-dashed border-soft p-7 text-center">
            <p className="text-sm font-medium text-ink">未检测到掉宝任务</p>
            <p className="mt-1 text-xs text-muted">
              请确认该直播间正在进行掉宝活动，或在参数中直接粘贴 totalv2 链接
            </p>
          </div>
        ) : groups.length > 0 ? (
          <>
            <div className="flex items-center justify-between text-sm text-muted">
              <span>
                共发现 <strong className="text-ink">{groups.length}</strong> 个任务分组（可多选）
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIdx(allSelected ? new Set() : new Set(groups.map((_, i) => i)))
                }
                className="font-semibold text-sky-600 hover:underline dark:text-sky-400 cursor-pointer"
              >
                {allSelected ? "取消全选" : "全选"}
              </button>
            </div>
            {groups.map((g, idx) => {
              const checked = selectedIdx.has(idx);
              return (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  key={`${g.label}-${idx}`}
                  onClick={() => toggleGroup(idx)}
                  className={`block w-full rounded-xl border p-4 text-left transition cursor-pointer ${
                    checked
                      ? "border-pink-500/60 bg-pink-500/8"
                      : "border-soft hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          checked
                            ? "border-pink-500 bg-pink-500 text-white"
                            : "border-[var(--border-strong)]"
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <Calendar className="h-4 w-4 shrink-0 text-sky-500" />
                      <span className="truncate text-sm font-bold text-ink">{g.label}</span>
                      {g.active && (
                        <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          当前默认
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-xs font-medium text-muted tabular-nums">
                      {g.taskIds.length} 个任务
                    </span>
                  </div>

                  {g.previewNames.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 pl-7">
                      {g.previewNames.map((name, i) => (
                        <span
                          key={i}
                          className="surface-subtle rounded-md px-2 py-0.5 text-xs font-medium text-sub"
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
                </button>
              );
            })}
          </>
        ) : null}
      </div>
    </Modal>
  );
};
