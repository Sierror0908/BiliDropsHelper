import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Sparkles } from "lucide-react";
import { api } from "../../api";
import { saveGlobalConfigPatch, useSavedIndicator } from "../../hooks/useAutoConfig";
import type { GlobalConfig } from "../../types";
import { clampNumber } from "../../utils/format";
import type { NotifyFn } from "../Toaster";
import { Drawer, Switch } from "../ui";

const STAGGER_PRESETS = [0, 200, 400, 1000];

interface ParamsDrawerProps {
  open: boolean;
  onClose: () => void;
  config: GlobalConfig;
  onOpenDiscover: () => void;
  onNotify: NotifyFn;
}

export const ParamsDrawer: React.FC<ParamsDrawerProps> = ({
  open,
  onClose,
  config,
  onOpenDiscover,
  onNotify,
}) => {
  const [savedFlash, pulseSaved] = useSavedIndicator();
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [roomsText, setRoomsText] = useState(config.sharedRoomIds.join(", "));
  const [tasksText, setTasksText] = useState(config.sharedTaskIds.join(", "));
  const [threadCount, setThreadCount] = useState(config.defaultThreadCount);
  const [refreshSecs, setRefreshSecs] = useState(String(config.taskQueryIntervalSeconds));
  const [staggerMs, setStaggerMs] = useState(String(config.staggerMs));

  const dirtyRef = useRef({ rooms: false, tasks: false, threads: false, refresh: false, stagger: false });
  const valsRef = useRef({ roomsText, tasksText, threadCount, refreshSecs, staggerMs });
  valsRef.current = { roomsText, tasksText, threadCount, refreshSecs, staggerMs };
  const timersRef = useRef<Record<string, number | undefined>>({});

  const configRoomsJoined = config.sharedRoomIds.join(", ");
  const configTasksJoined = config.sharedTaskIds.join(", ");

  useEffect(() => {
    if (!dirtyRef.current.rooms) setRoomsText(configRoomsJoined);
  }, [configRoomsJoined]);

  useEffect(() => {
    if (!dirtyRef.current.tasks) setTasksText(configTasksJoined);
  }, [configTasksJoined]);

  useEffect(() => {
    if (!dirtyRef.current.threads) setThreadCount(config.defaultThreadCount);
  }, [config.defaultThreadCount]);

  useEffect(() => {
    if (!dirtyRef.current.refresh) setRefreshSecs(String(config.taskQueryIntervalSeconds));
  }, [config.taskQueryIntervalSeconds]);

  useEffect(() => {
    if (!dirtyRef.current.stagger) setStaggerMs(String(config.staggerMs));
  }, [config.staggerMs]);

  const commit = useCallback(
    (patch: Partial<GlobalConfig>) => {
      void saveGlobalConfigPatch(patch, (err) => onNotify(`保存失败：${err}`, "error")).then(
        (res) => {
          if (res) pulseSaved();
        }
      );
    },
    [onNotify, pulseSaved]
  );

  const clearTimer = (key: string) => {
    const t = timersRef.current[key];
    if (t !== undefined) {
      window.clearTimeout(t);
      timersRef.current[key] = undefined;
    }
  };

  const flushRooms = useCallback(async () => {
    clearTimer("rooms");
    if (!dirtyRef.current.rooms) return;
    dirtyRef.current.rooms = false;
    try {
      const parsed = await api.parseRoomIds(valsRef.current.roomsText);
      commit({ sharedRoomIds: parsed });
    } catch (err) {
      onNotify(String(err), "error");
    }
  }, [commit, onNotify]);

  const flushTasks = useCallback(async () => {
    clearTimer("tasks");
    if (!dirtyRef.current.tasks) return;
    dirtyRef.current.tasks = false;
    try {
      const parsed = await api.parseTaskIds(valsRef.current.tasksText);
      commit({ sharedTaskIds: parsed });
    } catch (err) {
      onNotify(String(err), "error");
    }
  }, [commit, onNotify]);

  const flushThreads = useCallback(() => {
    clearTimer("threads");
    if (!dirtyRef.current.threads) return;
    dirtyRef.current.threads = false;
    commit({ defaultThreadCount: valsRef.current.threadCount });
  }, [commit]);

  const flushRefresh = useCallback(
    (normalize = false) => {
      clearTimer("refresh");
      const clamped = clampNumber(valsRef.current.refreshSecs, 3, 600, 5);
      if (normalize) setRefreshSecs(String(clamped));
      if (!dirtyRef.current.refresh) return;
      dirtyRef.current.refresh = false;
      commit({ taskQueryIntervalSeconds: clamped });
    },
    [commit]
  );

  const flushStagger = useCallback(
    (normalize = false) => {
      clearTimer("stagger");
      const clamped = clampNumber(valsRef.current.staggerMs, 0, 10000, 1000);
      if (normalize) setStaggerMs(String(clamped));
      if (!dirtyRef.current.stagger) return;
      dirtyRef.current.stagger = false;
      commit({ staggerMs: clamped });
    },
    [commit]
  );

  const flushAll = useCallback(() => {
    void flushRooms();
    void flushTasks();
    flushThreads();
    flushRefresh(false);
    flushStagger(false);
  }, [flushRooms, flushTasks, flushThreads, flushRefresh, flushStagger]);

  const handleClose = () => {
    flushAll();
    onClose();
  };

  useEffect(() => () => flushAll(), [flushAll]);

  const showStagger = showAdvanced || Boolean(config.developerMode);

  return (
    <Drawer
      open={open}
      onClose={handleClose}
      title={
        <span className="inline-flex items-center gap-2">
          全局挂机参数
          <span
            aria-live="polite"
            className={`inline-flex items-center gap-1 text-[11.5px] font-normal text-emerald-600 transition-opacity duration-200 dark:text-emerald-400 ${
              savedFlash ? "opacity-100" : "opacity-0"
            }`}
          >
            <Check className="h-3 w-3" />
            已生效
          </span>
        </span>
      }
    >
      <div className="space-y-5">
        {/* Rooms */}
        <div>
          <label className="field-label" htmlFor="pd-rooms">
            直播间号
          </label>
          <input
            id="pd-rooms"
            type="text"
            value={roomsText}
            onChange={(e) => {
              setRoomsText(e.target.value);
              dirtyRef.current.rooms = true;
              clearTimer("rooms");
              timersRef.current.rooms = window.setTimeout(() => void flushRooms(), 500);
            }}
            onBlur={() => void flushRooms()}
            placeholder="例如 23612045，或直接粘贴直播间网址"
            className="surface-input h-9 w-full rounded-lg px-3 font-mono text-[13px]"
          />
        </div>

        {/* Tasks */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="field-label !mb-0" htmlFor="pd-tasks">
              任务 ID
              <span className="ml-1.5 font-mono text-[12px] font-normal text-muted">
                ({config.sharedTaskIds.length})
              </span>
            </label>
            <button
              type="button"
              onClick={() => {
                handleClose();
                onOpenDiscover();
              }}
              className="inline-flex cursor-pointer items-center gap-1 text-[12.5px] font-medium text-[#fb7299] hover:underline"
            >
              <Sparkles className="h-3.5 w-3.5" />
              自动发现
            </button>
          </div>
          <textarea
            id="pd-tasks"
            rows={4}
            value={tasksText}
            onChange={(e) => {
              setTasksText(e.target.value);
              dirtyRef.current.tasks = true;
              clearTimer("tasks");
              timersRef.current.tasks = window.setTimeout(() => void flushTasks(), 600);
            }}
            onBlur={() => void flushTasks()}
            placeholder="支持逗号分隔或直接粘贴 totalv2 链接"
            className="surface-input w-full resize-y rounded-lg px-3 py-2.5 font-mono text-[12.5px] leading-relaxed"
          />
        </div>

        {/* Thread count */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="field-label !mb-0" htmlFor="pd-threads">
              并发线程数
              <span className="ml-1.5 font-normal text-muted">推荐 60~80</span>
            </label>
            <span className="param-val text-[13.5px] font-semibold">{threadCount}</span>
          </div>
          <input
            id="pd-threads"
            type="range"
            min={1}
            max={128}
            value={threadCount}
            onChange={(e) => {
              setThreadCount(Number(e.target.value));
              dirtyRef.current.threads = true;
              clearTimer("threads");
              timersRef.current.threads = window.setTimeout(flushThreads, 250);
            }}
            onPointerUp={flushThreads}
            onKeyUp={flushThreads}
            onBlur={flushThreads}
            className="bdh-slider"
          />
        </div>

        {/* Refresh interval */}
        <div className="flex items-center justify-between gap-3 border-t border-soft pt-4">
          <label className="text-[14px] font-medium text-ink" htmlFor="pd-refresh">
            进度刷新间隔
          </label>
          <div className="flex items-center gap-2">
            <input
              id="pd-refresh"
              type="number"
              min={3}
              max={600}
              value={refreshSecs}
              onChange={(e) => {
                setRefreshSecs(e.target.value);
                dirtyRef.current.refresh = true;
                clearTimer("refresh");
                timersRef.current.refresh = window.setTimeout(() => flushRefresh(false), 500);
              }}
              onBlur={() => flushRefresh(true)}
              className="surface-input h-9 w-22 rounded-lg px-3 text-right font-mono text-[13px] tabular-nums"
            />
            <span className="text-[13px] text-muted">秒</span>
          </div>
        </div>

        {/* Auto-claim */}
        <div className="border-t border-soft pt-4">
          <Switch
            checked={config.autoClaimRewards}
            onChange={(v) => commit({ autoClaimRewards: v })}
            label="达标自动领奖"
          />
        </div>

        {/* Stagger */}
        <div className="border-t border-soft pt-4">
          {!config.developerMode && (
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium text-sub transition hover:text-ink"
            >
              {showAdvanced ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
              高级选项（建连错峰）
            </button>
          )}

          {showStagger && (
            <div className={config.developerMode ? "space-y-2.5" : "mt-3 space-y-2.5"}>
              <label className="field-label" htmlFor="pd-stagger">
                建连错峰（ms）
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="pd-stagger"
                  type="number"
                  min={0}
                  max={10000}
                  step={50}
                  value={staggerMs}
                  onChange={(e) => {
                    setStaggerMs(e.target.value);
                    dirtyRef.current.stagger = true;
                    clearTimer("stagger");
                    timersRef.current.stagger = window.setTimeout(() => flushStagger(false), 500);
                  }}
                  onBlur={() => flushStagger(true)}
                  className="surface-input h-9 w-24 rounded-lg px-3 text-right font-mono text-[13px] tabular-nums"
                />
                <div className="flex items-center gap-1">
                  {STAGGER_PRESETS.map((ms) => {
                    const active = staggerMs.trim() !== "" && Number(staggerMs) === ms;
                    return (
                      <button
                        key={ms}
                        type="button"
                        onClick={() => {
                          clearTimer("stagger");
                          dirtyRef.current.stagger = false;
                          setStaggerMs(String(ms));
                          commit({ staggerMs: ms });
                        }}
                        aria-pressed={active}
                        className={`btn btn-sm !px-2.5 font-mono ${
                          active ? "btn-soft-pink" : "btn-ghost"
                        }`}
                      >
                        {ms}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
};
