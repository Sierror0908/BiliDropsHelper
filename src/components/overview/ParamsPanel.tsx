import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Sliders,
  Sparkles,
} from "lucide-react";
import { api } from "../../api";
import type { GlobalConfig } from "../../types";
import { useDraft } from "../../hooks/useDraft";
import { clampNumber } from "../../utils/format";
import type { NotifyFn } from "../Toaster";
import { Switch } from "../ui";

const EXPANDED_KEY = "bdh_params_expanded";
const STAGGER_PRESETS = [0, 200, 400, 1000];

interface ParamsPanelProps {
  config: GlobalConfig;
  configRef: React.MutableRefObject<GlobalConfig>;
  onConfigSaved: (config: GlobalConfig) => void;
  onOpenDiscover: () => void;
  onNotify: NotifyFn;
}

interface ParamsDraft {
  roomsText: string;
  tasksText: string;
  threadCount: number;
  refreshSecs: string;
  staggerMs: string;
  autoClaim: boolean;
}

function readExpandedPref(): boolean | null {
  try {
    const v = localStorage.getItem(EXPANDED_KEY);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

export const ParamsPanel: React.FC<ParamsPanelProps> = ({
  config,
  configRef,
  onConfigSaved,
  onOpenDiscover,
  onNotify,
}) => {
  const source = useMemo<ParamsDraft>(
    () => ({
      roomsText: config.sharedRoomIds.join(", "),
      tasksText: config.sharedTaskIds.join(", "),
      threadCount: config.defaultThreadCount,
      refreshSecs: String(config.taskQueryIntervalSeconds),
      staggerMs: String(config.staggerMs),
      autoClaim: config.autoClaimRewards,
    }),
    [
      config.sharedRoomIds,
      config.sharedTaskIds,
      config.defaultThreadCount,
      config.taskQueryIntervalSeconds,
      config.staggerMs,
      config.autoClaimRewards,
    ]
  );
  const { draft, patch, dirty, reset } = useDraft(source);
  const [saving, setSaving] = useState(false);

  const unconfigured = config.sharedTaskIds.length === 0 || config.sharedRoomIds.length === 0;
  // Set-and-forget parameters: collapsed by default once configured, remembered per user.
  const [expanded, setExpanded] = useState<boolean>(() => readExpandedPref() ?? unconfigured);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    if (unconfigured) setExpanded(true);
  }, [unconfigured]);

  const toggleExpanded = () => {
    setExpanded((v) => {
      try {
        localStorage.setItem(EXPANDED_KEY, v ? "0" : "1");
      } catch {
        // ignore
      }
      return !v;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const [parsedRooms, parsedTasks] = await Promise.all([
        api.parseRoomIds(draft.roomsText),
        api.parseTaskIds(draft.tasksText),
      ]);
      const updated = await api.updateGlobalConfig({
        ...configRef.current,
        sharedRoomIds: parsedRooms,
        sharedTaskIds: parsedTasks,
        defaultThreadCount: draft.threadCount,
        taskQueryIntervalSeconds: clampNumber(draft.refreshSecs, 3, 600, 5),
        staggerMs: clampNumber(draft.staggerMs, 0, 10000, 1000),
        autoClaimRewards: draft.autoClaim,
      });
      onConfigSaved(updated);
      reset();
      onNotify("挂机参数已保存并立即生效");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const showStagger = showAdvanced || Boolean(config.developerMode);

  return (
    <section className="card" aria-label="挂机参数">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <button
          type="button"
          onClick={toggleExpanded}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pink-500/10 text-pink-500">
            <Sliders className="h-4 w-4" />
          </span>
          <span className="shrink-0 text-[15px] font-bold text-ink">挂机参数</span>
          {dirty && (
            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              未保存
            </span>
          )}
          {!expanded && (
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              <SummaryChip label="房间" value={config.sharedRoomIds.join(", ") || "未设"} warn={config.sharedRoomIds.length === 0} />
              <SummaryChip label="任务" value={`${config.sharedTaskIds.length} 个`} warn={config.sharedTaskIds.length === 0} />
              <SummaryChip label="线程" value={String(config.defaultThreadCount)} />
              <SummaryChip label="刷新" value={`${config.taskQueryIntervalSeconds}s`} />
              <SummaryChip label="自动领奖" value={config.autoClaimRewards ? "开" : "关"} />
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" onClick={onOpenDiscover} className="btn btn-soft-pink btn-sm">
            <Sparkles className="h-3.5 w-3.5" />
            发现任务
          </button>
          <button
            type="button"
            onClick={toggleExpanded}
            aria-label={expanded ? "收起参数" : "编辑参数"}
            className="btn btn-ghost btn-sm"
          >
            {expanded ? "收起" : "编辑"}
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-4 border-t border-soft px-4 pb-4 pt-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-5">
              <label className="field-label" htmlFor="pp-rooms">
                直播间号
              </label>
              <input
                id="pp-rooms"
                type="text"
                value={draft.roomsText}
                onChange={(e) => patch({ roomsText: e.target.value })}
                placeholder="例如 23612045，支持粘贴直播间链接"
                className="surface-input h-9 w-full rounded-lg px-3 font-mono text-sm"
              />
            </div>
            <div className="md:col-span-4">
              <div className="mb-1.5 flex items-center justify-between">
                <label className="field-label !mb-0" htmlFor="pp-threads">
                  并发线程数 <span className="font-normal text-muted">（推荐 60~80）</span>
                </label>
                <span className="font-mono text-sm font-bold tabular-nums text-pink-500">
                  {draft.threadCount}
                </span>
              </div>
              <input
                id="pp-threads"
                type="range"
                min={1}
                max={128}
                value={draft.threadCount}
                onChange={(e) => patch({ threadCount: Number(e.target.value) })}
                className="mt-2 h-2 w-full cursor-pointer accent-pink-500"
              />
            </div>
            <div className="md:col-span-3">
              <label className="field-label" htmlFor="pp-refresh">
                进度刷新间隔（秒）
              </label>
              <input
                id="pp-refresh"
                type="number"
                min={3}
                max={600}
                value={draft.refreshSecs}
                onChange={(e) => patch({ refreshSecs: e.target.value })}
                onBlur={() =>
                  patch({ refreshSecs: String(clampNumber(draft.refreshSecs, 3, 600, 5)) })
                }
                className="surface-input h-9 w-full rounded-lg px-3 text-sm tabular-nums"
              />
            </div>

            <div className="md:col-span-12">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="field-label !mb-0" htmlFor="pp-tasks">
                  掉宝任务 ID <span className="font-normal text-muted">（支持直接粘贴 totalv2 链接）</span>
                </label>
                <span className="text-xs text-muted tabular-nums">
                  当前 {config.sharedTaskIds.length} 个
                </span>
              </div>
              <textarea
                id="pp-tasks"
                rows={2}
                value={draft.tasksText}
                onChange={(e) => patch({ tasksText: e.target.value })}
                placeholder="点击「发现任务」自动获取，或手动粘贴 task_ids"
                className="surface-input w-full resize-y rounded-lg px-3 py-2 font-mono text-xs leading-relaxed"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Switch
                checked={draft.autoClaim}
                onChange={(v) => patch({ autoClaim: v })}
                label="达标自动领奖"
              />
              {!config.developerMode && (
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  aria-expanded={showAdvanced}
                  className="text-xs font-medium text-muted hover:text-ink cursor-pointer"
                >
                  {showAdvanced ? "隐藏高级选项" : "高级选项"}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {dirty && (
                <button type="button" onClick={reset} className="btn btn-ghost btn-sm">
                  <RotateCcw className="h-3.5 w-3.5" />
                  撤销
                </button>
              )}
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={handleSave}
                className={`btn btn-sm ${dirty ? "btn-blue" : "btn-secondary"}`}
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {dirty ? "应用修改" : "已保存"}
              </button>
            </div>
          </div>

          {showStagger && (
            <div className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sub" htmlFor="pp-stagger">
                  <span className="font-medium">建连错峰 (ms)</span>
                  <input
                    id="pp-stagger"
                    type="number"
                    min={0}
                    max={10000}
                    step={50}
                    value={draft.staggerMs}
                    onChange={(e) => patch({ staggerMs: e.target.value })}
                    className="surface-input h-8 w-24 rounded-lg px-2.5 text-sm tabular-nums"
                  />
                </label>
                <div className="flex items-center gap-1">
                  {STAGGER_PRESETS.map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => patch({ staggerMs: String(ms) })}
                      aria-pressed={Number(draft.staggerMs) === ms}
                      className={`btn btn-sm !h-7 !px-2 text-xs ${
                        Number(draft.staggerMs) === ms ? "btn-soft-pink" : "btn-ghost"
                      }`}
                    >
                      {ms}ms
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-xs text-muted">
                0ms 全速并发；若遇 B 站限频可调高至 400~1000ms
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const SummaryChip: React.FC<{ label: string; value: string; warn?: boolean }> = ({
  label,
  value,
  warn,
}) => (
  <span
    className={`inline-flex max-w-[16rem] items-center gap-1 truncate rounded-md px-2 py-0.5 text-xs ${
      warn
        ? "bg-amber-500/14 text-amber-700 dark:text-amber-300"
        : "surface-subtle text-sub"
    }`}
  >
    <span className="text-muted">{label}</span>
    <span className="truncate font-semibold tabular-nums">{value}</span>
  </span>
);
