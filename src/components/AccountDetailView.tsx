import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Gauge,
  Gift,
  Loader2,
  Play,
  QrCode,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Target,
  Trash2,
} from "lucide-react";
import type { AccountActions } from "../App";
import { api } from "../api";
import { useSavedIndicator } from "../hooks/useAutoConfig";
import { useAccountRuntime } from "../store/appStore";
import type { AccountSummary, GlobalConfig } from "../types";
import {
  buildVisualTaskGroups,
  computeTaskStats,
  formatDurationZh,
  getAccountStatus,
  isRuntimeActive,
} from "../utils/format";
import { ConfirmModal } from "./ConfirmModal";
import { TaskMilestoneBoard, WatchSparkline } from "./ProgressVisuals";
import type { NotifyFn } from "./Toaster";
import { Avatar, Drawer, IconButton, StatusLabel, Switch } from "./ui";

interface AccountDetailViewProps {
  account: AccountSummary;
  globalConfig: GlobalConfig;
  claimingIds: ReadonlySet<string>;
  isRefreshing: boolean;
  isClaiming: boolean;
  isVerifying: boolean;
  isToggling: boolean;
  actions: AccountActions;
  onRemove: () => Promise<void>;
  onOpenDiscover: () => void;
  onBack: () => void;
  onNotify: NotifyFn;
}

type AutoClaimMode = "global" | "on" | "off";

function formatDurationMono(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(rem).padStart(2, "0")}s`;
  return `${rem}s`;
}

export const AccountDetailView: React.FC<AccountDetailViewProps> = ({
  account,
  globalConfig,
  claimingIds,
  isRefreshing,
  isClaiming,
  isVerifying,
  isToggling,
  actions,
  onRemove,
  onOpenDiscover,
  onBack,
  onNotify,
}) => {
  const runtime = useAccountRuntime(account.id);
  const [savedFlash, pulseSaved] = useSavedIndicator();

  const [labelText, setLabelText] = useState(account.label);
  const [notesText, setNotesText] = useState(account.notes);
  const [roomsText, setRoomsText] = useState(account.roomIds.join(", "));
  const [tasksText, setTasksText] = useState(account.taskIds.join(", "));
  const [threadCount, setThreadCount] = useState(account.threadCount);

  const dirtyRef = useRef({ label: false, notes: false, rooms: false, tasks: false, threads: false });
  const valsRef = useRef({ labelText, notesText, roomsText, tasksText, threadCount });
  valsRef.current = { labelText, notesText, roomsText, tasksText, threadCount };
  const timersRef = useRef<Record<string, number | undefined>>({});

  const accRoomsJoined = account.roomIds.join(", ");
  const accTasksJoined = account.taskIds.join(", ");

  useEffect(() => {
    if (!dirtyRef.current.label) setLabelText(account.label);
  }, [account.label]);
  useEffect(() => {
    if (!dirtyRef.current.notes) setNotesText(account.notes);
  }, [account.notes]);
  useEffect(() => {
    if (!dirtyRef.current.rooms) setRoomsText(accRoomsJoined);
  }, [accRoomsJoined]);
  useEffect(() => {
    if (!dirtyRef.current.tasks) setTasksText(accTasksJoined);
  }, [accTasksJoined]);
  useEffect(() => {
    if (!dirtyRef.current.threads) setThreadCount(account.threadCount);
  }, [account.threadCount]);

  const [configOpen, setConfigOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const status = getAccountStatus(account.authStatus, runtime);
  const isRunning = isRuntimeActive(runtime);
  const isStopping = runtime.status === "stopping";
  const isExpired = status.key === "expired";
  const stats = computeTaskStats(runtime.tasks);
  const visualGroups = useMemo(() => buildVisualTaskGroups(runtime.tasks), [runtime.tasks]);
  const effectiveRoomIds = account.useGlobalConfig ? globalConfig.sharedRoomIds : account.roomIds;
  const autoClaimMode: AutoClaimMode =
    account.autoClaimOverride === null ? "global" : account.autoClaimOverride ? "on" : "off";

  const allExpanded =
    visualGroups.length > 0 && visualGroups.every((g) => expandedKeys.has(g.key));

  const toggleGroupKey = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllGroups = () => {
    if (allExpanded) setExpandedKeys(new Set());
    else setExpandedKeys(new Set(visualGroups.map((g) => g.key)));
  };

  const clearTimer = (key: string) => {
    const t = timersRef.current[key];
    if (t !== undefined) {
      window.clearTimeout(t);
      timersRef.current[key] = undefined;
    }
  };

  const patchAccount = useCallback(
    async (payload: Parameters<typeof api.updateAccount>[0]) => {
      try {
        await api.updateAccount(payload);
        pulseSaved();
      } catch (err) {
        onNotify(String(err), "error");
      }
    },
    [onNotify, pulseSaved]
  );

  const flushLabel = useCallback(() => {
    clearTimer("label");
    if (!dirtyRef.current.label) return;
    dirtyRef.current.label = false;
    const trimmed = valsRef.current.labelText.trim();
    if (!trimmed) {
      setLabelText(account.label);
      return;
    }
    if (trimmed !== account.label) {
      void patchAccount({ id: account.id, label: trimmed });
    }
  }, [account.id, account.label, patchAccount]);

  const flushNotes = useCallback(() => {
    clearTimer("notes");
    if (!dirtyRef.current.notes) return;
    dirtyRef.current.notes = false;
    void patchAccount({ id: account.id, notes: valsRef.current.notesText });
  }, [account.id, patchAccount]);

  const flushRooms = useCallback(async () => {
    clearTimer("rooms");
    if (!dirtyRef.current.rooms) return;
    dirtyRef.current.rooms = false;
    try {
      const parsed = await api.parseRoomIds(valsRef.current.roomsText);
      await patchAccount({ id: account.id, roomIds: parsed });
    } catch (err) {
      onNotify(String(err), "error");
    }
  }, [account.id, onNotify, patchAccount]);

  const flushTasks = useCallback(async () => {
    clearTimer("tasks");
    if (!dirtyRef.current.tasks) return;
    dirtyRef.current.tasks = false;
    try {
      const parsed = await api.parseTaskIds(valsRef.current.tasksText);
      await patchAccount({ id: account.id, taskIds: parsed });
    } catch (err) {
      onNotify(String(err), "error");
    }
  }, [account.id, onNotify, patchAccount]);

  const flushThreads = useCallback(() => {
    clearTimer("threads");
    if (!dirtyRef.current.threads) return;
    dirtyRef.current.threads = false;
    void patchAccount({ id: account.id, threadCount: valsRef.current.threadCount });
  }, [account.id, patchAccount]);

  const flushAll = useCallback(() => {
    flushLabel();
    flushNotes();
    void flushRooms();
    void flushTasks();
    flushThreads();
  }, [flushLabel, flushNotes, flushRooms, flushTasks, flushThreads]);

  useEffect(() => () => flushAll(), [flushAll]);

  const handleCloseDrawer = () => {
    flushAll();
    setConfigOpen(false);
  };

  return (
    <div className="flex min-h-full flex-col">
      {/* Elevated 56px Breadcrumb Header */}
      <header className="surface-header sticky top-0 z-10 flex h-14 items-center justify-between gap-3 px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted transition hover:bg-[var(--bg-hover)] hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
            工作台
          </button>
          <span className="text-muted/60">/</span>
          <Avatar src={account.profile?.avatarDataUrl} alt={account.label} size={26} />
          <span className="truncate text-[15px] font-semibold text-ink">{account.label}</span>
          {account.profile && (
            <span className="hidden font-mono text-[12px] tabular-nums text-muted md:inline">
              LV{account.profile.level} · {account.profile.uid}
            </span>
          )}
          <StatusLabel status={status.key} label={status.label} />
        </div>

        <div className="flex items-center gap-1.5">
          <IconButton
            size="sm"
            label="重新扫码"
            tooltipPlacement="bottom"
            onClick={() => actions.reauth(account)}
            icon={<QrCode className="h-4 w-4" />}
          />
          <IconButton
            size="sm"
            label="校验登录"
            tooltipPlacement="bottom"
            disabled={isVerifying}
            onClick={() => actions.verify(account.id)}
            icon={
              isVerifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )
            }
          />
          <IconButton
            size="sm"
            label="账号参数"
            tooltipPlacement="bottom"
            active={configOpen}
            onClick={() => setConfigOpen(true)}
            icon={<Sliders className="h-4 w-4" />}
          />
          <IconButton
            size="sm"
            label="移除账号"
            tooltipPlacement="bottom"
            disabled={removing}
            onClick={() => setConfirmRemove(true)}
            icon={<Trash2 className="h-4 w-4 text-muted hover:text-rose-500" />}
          />

          <div className="mx-1 h-4 w-px bg-[var(--border-soft)]" />

          {isRunning || isStopping ? (
            <button
              key="stop-detail"
              type="button"
              disabled={isStopping || isToggling}
              onClick={() => actions.stop(account.id)}
              className="btn btn-soft-danger"
            >
              {isStopping || isToggling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3 w-3 fill-current" />
              )}
              {isStopping || isToggling ? "停止中" : "停止"}
            </button>
          ) : (
            <button
              key="start-detail"
              type="button"
              disabled={isExpired || isToggling}
              onClick={() => actions.start(account.id)}
              className="btn btn-brand"
            >
              {isToggling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3 w-3 fill-current" />
              )}
              {isToggling ? "启动中" : "开始挂机"}
            </button>
          )}
        </div>
      </header>

      <div className="@container mx-auto w-full max-w-[1040px] space-y-5 px-6 py-5">
        {/* Inline alerts */}
        {isExpired && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/[0.08] px-4 py-3 text-[13px] text-rose-700 dark:text-rose-300">
            <span className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              登录已失效，重新扫码后即可继续挂机
            </span>
            <button
              type="button"
              onClick={() => actions.reauth(account)}
              className="btn btn-danger btn-sm"
            >
              重新扫码
            </button>
          </div>
        )}
        {runtime.errorMessage && !isExpired && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/[0.08] px-4 py-3 text-[13px] text-rose-700 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="break-all">{runtime.errorMessage}</span>
          </div>
        )}
        {runtime.zeroGrowthWarning && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/[0.09] px-4 py-3 text-[13px] text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            心跳正常但时长未增长：请确认直播间是否开播，或静置后调低线程数重试。
          </div>
        )}

        {/* Unified Telemetry + Rate Panel */}
        <section className="card grid grid-cols-1 divide-y divide-[var(--border-soft)] overflow-hidden @[740px]:grid-cols-[336px_1fr] @[740px]:divide-x @[740px]:divide-y-0">
          <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border-soft)]">
            <SpecCell
              icon={<Gauge className="h-3.5 w-3.5 text-[#fb7299]" />}
              label="实时倍率"
              value={
                runtime.avgSpeedMultiplier > 0 ? `${runtime.avgSpeedMultiplier.toFixed(1)}x` : "—"
              }
              meta={
                globalConfig.developerMode
                  ? `RTT ${runtime.avgLatencyMs}ms`
                  : account.useGlobalConfig
                  ? "跟随全局"
                  : "独立参数"
              }
            />
            <SpecCell
              icon={<Activity className="h-3.5 w-3.5 text-sky-500" />}
              label="活跃会话"
              value={`${runtime.activeSessions}/${runtime.targetSessions}`}
              meta={
                globalConfig.developerMode
                  ? `HB ${runtime.totalHeartbeatsOk}/${runtime.totalHeartbeatsErr}`
                  : effectiveRoomIds.length > 0
                  ? `${effectiveRoomIds.length} 个房间`
                  : "未设房间"
              }
            />
            <SpecCell
              icon={<Clock className="h-3.5 w-3.5 text-amber-500" />}
              label="本次有效"
              value={formatDurationMono(runtime.totalWatchGainedSecs)}
              title={formatDurationZh(runtime.totalWatchGainedSecs)}
              meta={isRunning ? "持续累计" : "本次累计"}
            />
            <SpecCell
              icon={<Target className="h-3.5 w-3.5 text-emerald-500" />}
              label="掉宝进度"
              value={`${stats.overallPercent}%`}
              meta={`${stats.completedMilestones}/${stats.totalMilestones} 档 · 已领 ${stats.claimedMilestones}`}
            />
          </div>

          <div className="px-5 py-4">
            <WatchSparkline
              history={runtime.history}
              height={120}
              lastSyncAt={runtime.lastTaskSyncAt}
            />
          </div>
        </section>

        {/* Full-width Live Rooms Strip */}
        {runtime.rooms.length > 0 && (
          <section className="card divide-y divide-[var(--border-soft)] overflow-hidden">
            {runtime.rooms.map((r) => (
              <div
                key={r.roomId}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 text-[13px]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="inline-flex shrink-0 items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        r.liveStatus === 1 ? "bg-emerald-500" : "bg-zinc-400"
                      }`}
                    />
                    <span className="param-val text-[13px] font-semibold">{r.roomId}</span>
                  </span>
                  {r.uname && <span className="shrink-0 font-medium text-ink">{r.uname}</span>}
                  {r.title && <span className="min-w-0 truncate text-muted">{r.title}</span>}
                </div>
                <span className="shrink-0 rounded-md border border-soft bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[12px] tabular-nums text-sub">
                  {r.activeSessions}/{r.targetSessions} 会话
                </span>
              </div>
            ))}
          </section>
        )}

        {/* Drop Tasks Table */}
        <section className="space-y-3" aria-label="掉宝任务">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-[15px] font-semibold text-ink">掉宝任务</h2>
              <span className="font-mono text-[12.5px] tabular-nums text-muted">
                {visualGroups.length} 组
                {stats.claimableMilestones > 0 ? ` · ${stats.claimableMilestones} 可领` : ""}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {visualGroups.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAllGroups}
                  className="btn btn-ghost btn-sm"
                >
                  {allExpanded ? "全部收起" : "全部展开"}
                </button>
              )}
              <button type="button" onClick={onOpenDiscover} className="btn btn-soft-pink btn-sm">
                <Sparkles className="h-3.5 w-3.5" />
                发现任务
              </button>
              <IconButton
                size="sm"
                bordered
                label="刷新进度"
                disabled={isRefreshing}
                onClick={() => actions.refresh(account.id)}
                icon={<RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />}
              />
              <button
                type="button"
                disabled={isClaiming}
                onClick={() => actions.claim(account.id)}
                className={`btn btn-sm ${
                  stats.claimableMilestones > 0 || isClaiming ? "btn-reward" : "btn-secondary"
                }`}
              >
                {isClaiming ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Gift className="h-3.5 w-3.5" />
                )}
                {isClaiming
                  ? "领取中"
                  : stats.claimableMilestones > 0
                  ? `领取全部 (${stats.claimableMilestones})`
                  : "检查领奖"}
              </button>
            </div>
          </div>

          <TaskMilestoneBoard
            tasks={runtime.tasks}
            speedMultiplier={runtime.avgSpeedMultiplier}
            claimingIds={claimingIds}
            accountClaiming={isClaiming}
            onClaimTask={(ids) => actions.claim(account.id, ids)}
            expandedKeys={expandedKeys}
            onToggleKey={toggleGroupKey}
          />
        </section>
      </div>

      {/* Per-account config drawer (instant auto-save) */}
      <Drawer
        open={configOpen}
        onClose={handleCloseDrawer}
        title={
          <span className="inline-flex items-center gap-2">
            账号参数 · {account.label}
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
        <div className="space-y-4">
          <div>
            <label className="field-label" htmlFor="ad-label">
              备注名称
            </label>
            <input
              id="ad-label"
              type="text"
              value={labelText}
              onChange={(e) => {
                setLabelText(e.target.value);
                dirtyRef.current.label = true;
                clearTimer("label");
                timersRef.current.label = window.setTimeout(flushLabel, 500);
              }}
              onBlur={flushLabel}
              className="surface-input h-9 w-full rounded-lg px-3 text-[13px]"
            />
          </div>

          <div>
            <label className="field-label" htmlFor="ad-notes">
              备注
            </label>
            <input
              id="ad-notes"
              type="text"
              value={notesText}
              onChange={(e) => {
                setNotesText(e.target.value);
                dirtyRef.current.notes = true;
                clearTimer("notes");
                timersRef.current.notes = window.setTimeout(flushNotes, 500);
              }}
              onBlur={flushNotes}
              placeholder="可选"
              className="surface-input h-9 w-full rounded-lg px-3 text-[13px]"
            />
          </div>

          <div className="space-y-3.5 border-t border-soft pt-4">
            <Switch
              checked={account.useGlobalConfig}
              onChange={(v) => void patchAccount({ id: account.id, useGlobalConfig: v })}
              label="跟随全局参数"
            />
            <div className="flex items-center justify-between gap-3">
              <label className="text-[14px] font-medium text-ink" htmlFor="ad-autoclaim">
                自动领奖
              </label>
              <select
                id="ad-autoclaim"
                value={autoClaimMode}
                onChange={(e) => {
                  const mode = e.target.value as AutoClaimMode;
                  void patchAccount({
                    id: account.id,
                    autoClaimOverride: mode === "global" ? null : mode === "on",
                  });
                }}
                className="surface-input h-9 rounded-lg px-3 text-[13px]"
              >
                <option value="global">跟随全局（{globalConfig.autoClaimRewards ? "开" : "关"}）</option>
                <option value="on">开启</option>
                <option value="off">关闭</option>
              </select>
            </div>
          </div>

          {!account.useGlobalConfig && (
            <div className="space-y-4 border-t border-soft pt-4">
              <div>
                <label className="field-label" htmlFor="ad-rooms">
                  独立直播间号
                </label>
                <input
                  id="ad-rooms"
                  type="text"
                  value={roomsText}
                  onChange={(e) => {
                    setRoomsText(e.target.value);
                    dirtyRef.current.rooms = true;
                    clearTimer("rooms");
                    timersRef.current.rooms = window.setTimeout(() => void flushRooms(), 500);
                  }}
                  onBlur={() => void flushRooms()}
                  className="surface-input h-9 w-full rounded-lg px-3 font-mono text-[13px]"
                />
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="field-label !mb-0" htmlFor="ad-threads">
                    并发线程数
                  </label>
                  <span className="param-val text-[13px] font-semibold">{threadCount}</span>
                </div>
                <input
                  id="ad-threads"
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
              <div>
                <label className="field-label" htmlFor="ad-tasks">
                  独立任务 ID
                </label>
                <textarea
                  id="ad-tasks"
                  rows={3}
                  value={tasksText}
                  onChange={(e) => {
                    setTasksText(e.target.value);
                    dirtyRef.current.tasks = true;
                    clearTimer("tasks");
                    timersRef.current.tasks = window.setTimeout(() => void flushTasks(), 600);
                  }}
                  onBlur={() => void flushTasks()}
                  className="surface-input w-full resize-y rounded-lg px-3 py-2 font-mono text-[12.5px] leading-relaxed"
                />
              </div>
            </div>
          )}
        </div>
      </Drawer>

      <ConfirmModal
        open={confirmRemove}
        title="移除该账号？"
        description={`将停止「${account.label}」的挂机连接并删除本机保存的登录凭据。`}
        confirmLabel="确认移除"
        busy={removing}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={async () => {
          setRemoving(true);
          try {
            await onRemove();
          } finally {
            setRemoving(false);
            setConfirmRemove(false);
          }
        }}
      />
    </div>
  );
};

const SpecCell: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  meta: string;
  title?: string;
}> = ({ icon, label, value, meta, title }) => (
  <div className="flex flex-col justify-between px-4 py-3.5">
    <div className="param-key flex items-center gap-1.5">
      {icon}
      {label}
    </div>
    <div
      title={title}
      className="param-val mt-2 whitespace-nowrap text-[20px] font-semibold leading-none tracking-tight"
    >
      {value}
    </div>
    <div className="mt-1.5 truncate font-mono text-[11.5px] tabular-nums text-muted">{meta}</div>
  </div>
);
