import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Gift,
  HeartPulse,
  Loader2,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Zap,
} from "lucide-react";
import type { AccountActions } from "../App";
import { api } from "../api";
import { useDraft } from "../hooks/useDraft";
import type { AccountRuntimeSnapshot, AccountSummary, GlobalConfig } from "../types";
import {
  computeTaskStats,
  formatDurationZh,
  getAccountStatus,
  isRuntimeActive,
} from "../utils/format";
import { ConfirmModal } from "./ConfirmModal";
import { ProgressRing, TaskMilestoneBoard, WatchSparkline } from "./ProgressVisuals";
import type { NotifyFn } from "./Toaster";
import { Avatar, IconButton, ProgressBar, StatusPill, Switch } from "./ui";

interface AccountDetailViewProps {
  account: AccountSummary;
  runtime: AccountRuntimeSnapshot;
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

interface AccountDraft {
  label: string;
  notes: string;
  useGlobal: boolean;
  roomsText: string;
  tasksText: string;
  threadCount: number;
  autoClaimMode: AutoClaimMode;
}

export const AccountDetailView: React.FC<AccountDetailViewProps> = ({
  account,
  runtime,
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
  const source = useMemo<AccountDraft>(
    () => ({
      label: account.label,
      notes: account.notes,
      useGlobal: account.useGlobalConfig,
      roomsText: account.roomIds.join(", "),
      tasksText: account.taskIds.join(", "),
      threadCount: account.threadCount,
      autoClaimMode:
        account.autoClaimOverride === null ? "global" : account.autoClaimOverride ? "on" : "off",
    }),
    [
      account.label,
      account.notes,
      account.useGlobalConfig,
      account.roomIds,
      account.taskIds,
      account.threadCount,
      account.autoClaimOverride,
    ]
  );
  const { draft, patch, dirty, reset } = useDraft(source);
  const [saving, setSaving] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  const status = getAccountStatus(account.authStatus, runtime);
  const isRunning = isRuntimeActive(runtime);
  const isStopping = runtime.status === "stopping";
  const isExpired = status.key === "expired";
  const stats = computeTaskStats(runtime.tasks);
  const rampPct =
    runtime.targetSessions > 0
      ? Math.round((runtime.activeSessions / runtime.targetSessions) * 100)
      : 0;
  const effectiveRoomIds = account.useGlobalConfig ? globalConfig.sharedRoomIds : account.roomIds;

  const handleSaveConfig = async () => {
    const label = draft.label.trim();
    if (!label) {
      onNotify("备注名称不能为空", "error");
      return;
    }
    setSaving(true);
    try {
      const [parsedRooms, parsedTasks] = draft.useGlobal
        ? [account.roomIds, account.taskIds]
        : await Promise.all([api.parseRoomIds(draft.roomsText), api.parseTaskIds(draft.tasksText)]);
      await api.updateAccount({
        id: account.id,
        label,
        notes: draft.notes,
        useGlobalConfig: draft.useGlobal,
        roomIds: parsedRooms,
        taskIds: parsedTasks,
        threadCount: draft.threadCount,
        autoClaimOverride: draft.autoClaimMode === "global" ? null : draft.autoClaimMode === "on",
      });
      reset();
      onNotify("账号配置已保存");
      setShowConfig(false);
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="btn btn-ghost btn-sm -ml-2">
        <ArrowLeft className="h-4 w-4" />
        挂机主页
      </button>

      {/* Hero */}
      <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar
            src={account.profile?.avatarDataUrl}
            alt={account.label}
            size={56}
            status={status.key}
            rounded="xl"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-bold text-ink">{account.label}</h2>
              {account.profile && (
                <span className="rounded-md bg-sky-500/12 px-1.5 py-0.5 text-xs font-bold text-sky-600 dark:text-sky-300">
                  LV{account.profile.level}
                </span>
              )}
              <StatusPill status={status.key} label={status.label} />
              {account.authStatus === "valid" && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  登录有效
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-sm text-muted">
              {account.profile ? `UID ${account.profile.uid}` : "待验证"} · 房间{" "}
              {effectiveRoomIds.join(", ") || "未设"} ·{" "}
              {account.useGlobalConfig ? "跟随主页参数" : "独立参数"}
            </p>
            {account.notes && <p className="mt-0.5 truncate text-xs text-muted">{account.notes}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <IconButton
            label="更新扫码登录"
            tooltipPlacement="bottom"
            onClick={() => actions.reauth(account)}
            icon={<QrCode className="h-4 w-4 text-pink-500" />}
          />
          <IconButton
            label={isVerifying ? "正在校验登录状态..." : "校验登录状态"}
            tooltipPlacement="bottom"
            disabled={isVerifying}
            onClick={() => actions.verify(account.id)}
            icon={
              isVerifying ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )
            }
          />
          <IconButton
            label="账号独立设置"
            tooltipPlacement="bottom"
            active={showConfig}
            aria-expanded={showConfig}
            onClick={() => setShowConfig((v) => !v)}
            icon={<Sliders className="h-4 w-4" />}
          />
          <IconButton
            label="移除该账号"
            tooltipPlacement="bottom"
            disabled={removing}
            onClick={() => setConfirmRemove(true)}
            icon={<Trash2 className="h-4 w-4 text-rose-500" />}
          />

          {isRunning || isStopping ? (
            <button
              type="button"
              disabled={isStopping || isToggling}
              onClick={() => actions.stop(account.id)}
              className="btn btn-danger ml-1"
            >
              {isStopping || isToggling ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Square className="h-4 w-4 fill-current" />
              )}
              {isStopping || isToggling ? "停止中..." : "停止挂机"}
            </button>
          ) : (
            <button
              type="button"
              disabled={isExpired || isToggling}
              onClick={() => actions.start(account.id)}
              className="btn btn-primary ml-1"
            >
              {isToggling ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              {isToggling ? "启动中..." : "开始挂机"}
            </button>
          )}
        </div>
      </section>

      {/* Per-account config */}
      {showConfig && (
        <section className="card space-y-4 p-5" aria-label="账号独立设置">
          <div className="flex items-center justify-between">
            <h3 className="section-title">
              账号独立设置
              {dirty && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  未保存
                </span>
              )}
            </h3>
            <button type="button" onClick={() => setShowConfig(false)} className="btn btn-ghost btn-sm">
              收起
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="ad-label">
                备注名称
              </label>
              <input
                id="ad-label"
                type="text"
                value={draft.label}
                onChange={(e) => patch({ label: e.target.value })}
                className="surface-input h-9 w-full rounded-lg px-3 text-sm"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="ad-notes">
                备注说明
              </label>
              <input
                id="ad-notes"
                type="text"
                value={draft.notes}
                onChange={(e) => patch({ notes: e.target.value })}
                placeholder="例如：守望先锋掉宝大号"
                className="surface-input h-9 w-full rounded-lg px-3 text-sm"
              />
            </div>
          </div>

          <div className="surface-subtle grid grid-cols-1 gap-4 rounded-xl p-4 md:grid-cols-2">
            <Switch
              checked={draft.useGlobal}
              onChange={(v) => patch({ useGlobal: v })}
              label="跟随主页参数"
              description="使用主页共享的房间号、任务 ID 与线程数"
            />
            <div className="flex items-center justify-between gap-3">
              <label className="text-sm font-semibold text-ink" htmlFor="ad-autoclaim">
                自动领奖
              </label>
              <select
                id="ad-autoclaim"
                value={draft.autoClaimMode}
                onChange={(e) => patch({ autoClaimMode: e.target.value as AutoClaimMode })}
                className="surface-input h-8 rounded-lg px-2.5 text-sm"
              >
                <option value="global">跟随主页 ({globalConfig.autoClaimRewards ? "开" : "关"})</option>
                <option value="on">强制开启</option>
                <option value="off">强制关闭</option>
              </select>
            </div>
          </div>

          {!draft.useGlobal && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="field-label" htmlFor="ad-rooms">
                  独立直播间号
                </label>
                <input
                  id="ad-rooms"
                  type="text"
                  value={draft.roomsText}
                  onChange={(e) => patch({ roomsText: e.target.value })}
                  className="surface-input h-9 w-full rounded-lg px-3 font-mono text-sm"
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="field-label !mb-0" htmlFor="ad-threads">
                    并发线程数
                  </label>
                  <strong className="font-mono text-sm tabular-nums text-pink-500">
                    {draft.threadCount}
                  </strong>
                </div>
                <input
                  id="ad-threads"
                  type="range"
                  min={1}
                  max={128}
                  value={draft.threadCount}
                  onChange={(e) => patch({ threadCount: Number(e.target.value) })}
                  className="mt-2 w-full cursor-pointer accent-pink-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="field-label" htmlFor="ad-tasks">
                  独立任务 ID
                </label>
                <textarea
                  id="ad-tasks"
                  rows={2}
                  value={draft.tasksText}
                  onChange={(e) => patch({ tasksText: e.target.value })}
                  className="surface-input w-full resize-y rounded-lg px-3 py-2 font-mono text-xs leading-relaxed"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            {dirty && (
              <button type="button" onClick={reset} className="btn btn-ghost">
                <RotateCcw className="h-4 w-4" />
                撤销
              </button>
            )}
            <button
              type="button"
              disabled={saving || !dirty}
              onClick={handleSaveConfig}
              className="btn btn-blue"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              保存设置
            </button>
          </div>
        </section>
      )}

      {/* Alerts */}
      {runtime.errorMessage && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-all">{runtime.errorMessage}</span>
        </div>
      )}
      {isExpired && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-700 dark:text-rose-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            登录已失效，重新扫码后即可继续挂机
          </span>
          <button type="button" onClick={() => actions.reauth(account)} className="btn btn-danger btn-sm">
            <QrCode className="h-3.5 w-3.5" />
            重新扫码
          </button>
        </div>
      )}
      {runtime.zeroGrowthWarning && (
        <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/12 px-4 py-3 text-sm font-medium text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            心跳正常但时长暂未增长：请确认直播间是否开播，或是否触发平台风控（建议静置 30 分钟后调低线程数重试）。
          </span>
        </div>
      )}

      {/* Telemetry + trend */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="card flex flex-col p-5">
          <div className="flex items-center justify-between">
            <span className="section-title">
              <HeartPulse className="h-4 w-4 text-pink-500" />
              会话状态
            </span>
            <span className="text-xs tabular-nums text-muted">
              {runtime.lastTaskSyncAt ? `同步于 ${runtime.lastTaskSyncAt}` : "未同步"}
            </span>
          </div>

          <div className="mt-4 flex items-center gap-5">
            <ProgressRing percent={stats.overallPercent} size={84} strokeWidth={7} sublabel="总进度" />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <div className="flex justify-between text-xs text-muted">
                  <span>活跃会话</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {runtime.activeSessions}/{runtime.targetSessions} ({rampPct}%)
                  </span>
                </div>
                <ProgressBar percent={rampPct} height={7} className="mt-1.5" label="会话建立进度" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="surface-subtle rounded-lg px-3 py-2">
                  <span className="block truncate text-xs text-muted">心跳 ✓/✗</span>
                  <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {runtime.totalHeartbeatsOk}
                  </span>
                  <span className="mx-1 text-muted">/</span>
                  <span className="text-sm font-bold tabular-nums text-rose-500">
                    {runtime.totalHeartbeatsErr}
                  </span>
                </div>
                <div className="surface-subtle rounded-lg px-3 py-2">
                  <span className="block text-xs text-muted">
                    {globalConfig.developerMode ? "倍率 / RTT" : "实时倍率"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    {runtime.avgSpeedMultiplier > 0 ? `${runtime.avgSpeedMultiplier.toFixed(1)}x` : "--"}
                    {globalConfig.developerMode && (
                      <span className="ml-1 font-mono text-xs text-muted">{runtime.avgLatencyMs}ms</span>
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="card p-5 xl:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="section-title">
              <Activity className="h-4 w-4 text-sky-500" />
              实时有效时长趋势
            </span>
            <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              本次增量：{formatDurationZh(runtime.totalWatchGainedSecs)}
            </span>
          </div>
          <WatchSparkline history={runtime.history} height={104} />
        </section>
      </div>

      {/* Live rooms */}
      {runtime.rooms.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {runtime.rooms.map((r) => (
            <div key={r.roomId} className="card flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`shrink-0 rounded px-1.5 py-px text-[11px] font-semibold ${
                      r.liveStatus === 1
                        ? "bg-rose-500/12 text-rose-600 dark:text-rose-300"
                        : "surface-subtle text-muted"
                    }`}
                  >
                    {r.liveStatus === 1 ? "直播中" : "未开播"}
                  </span>
                  <span className="font-mono text-sm font-bold text-ink">{r.roomId}</span>
                  {r.uname && <span className="truncate text-sm text-muted">{r.uname}</span>}
                </div>
                {r.title && <p className="mt-1 truncate text-sm text-sub">{r.title}</p>}
              </div>
              <div className="shrink-0 text-right text-xs tabular-nums">
                <div className="font-bold text-sky-600 dark:text-sky-400">
                  {r.activeSessions}/{r.targetSessions} 会话
                </div>
                <div className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                  +{formatDurationZh(r.watchGainedSecs)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Drop tasks */}
      <section className="space-y-3" aria-label="掉宝任务">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink">掉宝任务</h3>
            <p className="text-sm text-muted">
              达标 {stats.completedMilestones}/{stats.totalMilestones} · 已领 {stats.claimedMilestones} · 待领{" "}
              {stats.claimableMilestones}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onOpenDiscover} className="btn btn-soft-pink">
              <Sparkles className="h-4 w-4" />
              发现任务
            </button>
            <IconButton
              label={isRefreshing ? "刷新中..." : "立即刷新任务进度"}
              disabled={isRefreshing}
              onClick={() => actions.refresh(account.id)}
              icon={<RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin text-sky-500" : ""}`} />}
            />
            <button
              type="button"
              disabled={isClaiming}
              onClick={() => actions.claim(account.id)}
              className={`btn ${stats.claimableMilestones > 0 || isClaiming ? "btn-reward" : "btn-secondary"}`}
            >
              {isClaiming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}
              {isClaiming
                ? "领取中..."
                : stats.claimableMilestones > 0
                ? `一键领取 ${stats.claimableMilestones}`
                : "检查并领取"}
            </button>
          </div>
        </div>

        <TaskMilestoneBoard
          tasks={runtime.tasks}
          speedMultiplier={runtime.avgSpeedMultiplier}
          claimingIds={claimingIds}
          accountClaiming={isClaiming}
          onClaimTask={(ids) => actions.claim(account.id, ids)}
        />
      </section>

      <ConfirmModal
        open={confirmRemove}
        title="确认删除该账号？"
        description={`确定要移除账号「${account.label}」${
          account.profile ? `（UID ${account.profile.uid}）` : ""
        }吗？将会停止该账号正在运行的挂机连接，并清除本地保存的加密登录凭据，此操作不可撤销。`}
        confirmLabel="确认移除账号"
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
