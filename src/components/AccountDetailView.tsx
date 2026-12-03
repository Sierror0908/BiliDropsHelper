import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Gift,
  HeartPulse,
  Loader2,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  User,
  Zap,
} from "lucide-react";
import { api } from "../api";
import type {
  AccountRuntimeSnapshot,
  AccountSummary,
  GlobalConfig,
} from "../types";
import { computeTaskStats, formatDurationZh } from "../utils/format";
import { ConfirmModal } from "./ConfirmModal";
import {
  ProgressRing,
  TaskMilestoneBoard,
  WatchSparkline,
} from "./ProgressVisuals";
import { Tooltip } from "./Tooltip";

interface AccountDetailViewProps {
  account: AccountSummary;
  runtime: AccountRuntimeSnapshot;
  globalConfig: GlobalConfig;
  claimingIds: Set<string>;
  isRefreshing: boolean;
  isClaiming: boolean;
  isVerifying: boolean;
  isToggling: boolean;
  onStart: () => void;
  onStop: () => void;
  onRefreshTasks: () => void;
  onClaimTasks: (taskIds?: string[]) => void;
  onVerify: () => void;
  onReauth: () => void;
  onRemove: () => void;
  onOpenDiscover: () => void;
  onNotify: (msg: string, kind?: "info" | "error") => void;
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
  onStart,
  onStop,
  onRefreshTasks,
  onClaimTasks,
  onVerify,
  onReauth,
  onRemove,
  onOpenDiscover,
  onNotify,
}) => {
  const [label, setLabel] = useState(account.label);
  const [notes, setNotes] = useState(account.notes);
  const [useGlobal, setUseGlobal] = useState(account.useGlobalConfig);
  const [roomsText, setRoomsText] = useState(account.roomIds.join(", "));
  const [tasksText, setTasksText] = useState(account.taskIds.join(", "));
  const [threadCount, setThreadCount] = useState(account.threadCount);
  const [autoClaimMode, setAutoClaimMode] = useState<"global" | "on" | "off">(
    account.autoClaimOverride === null
      ? "global"
      : account.autoClaimOverride
      ? "on"
      : "off"
  );
  const [saving, setSaving] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setLabel(account.label);
    setNotes(account.notes);
    setUseGlobal(account.useGlobalConfig);
    setRoomsText(account.roomIds.join(", "));
    setTasksText(account.taskIds.join(", "));
    setThreadCount(account.threadCount);
    setAutoClaimMode(
      account.autoClaimOverride === null
        ? "global"
        : account.autoClaimOverride
        ? "on"
        : "off"
    );
    setConfirmRemove(false);
  }, [account]);

  const isRunning =
    runtime.status === "running" || runtime.status === "starting";
  const isStopping = runtime.status === "stopping";
  const isExpired = account.authStatus === "expired";
  const stats = computeTaskStats(runtime.tasks);
  const rampPct =
    runtime.targetSessions > 0
      ? Math.round((runtime.activeSessions / runtime.targetSessions) * 100)
      : 0;

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const parsedRooms = useGlobal
        ? account.roomIds
        : await api.parseRoomIds(roomsText);
      const parsedTasks = useGlobal
        ? account.taskIds
        : await api.parseTaskIds(tasksText);
      await api.updateAccount({
        id: account.id,
        label,
        notes,
        useGlobalConfig: useGlobal,
        roomIds: parsedRooms,
        taskIds: parsedTasks,
        threadCount,
        autoClaimOverride:
          autoClaimMode === "global" ? null : autoClaimMode === "on",
      });
      onNotify("账号配置已保存");
      setShowConfig(false);
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const effectiveRoomIds = account.useGlobalConfig
    ? globalConfig.sharedRoomIds
    : account.roomIds;

  return (
    <div className="space-y-5">
      {/* Account Hero Banner with Direct Icon Buttons */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center gap-4">
          <div className="relative">
            {account.profile?.avatarDataUrl ? (
              <img
                src={account.profile.avatarDataUrl}
                alt={account.label}
                className="h-14 w-14 rounded-2xl object-cover ring-2 ring-slate-200 dark:ring-slate-700"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-200 text-slate-500 dark:bg-slate-800">
                <User className="h-7 w-7" />
              </div>
            )}
            <span
              className={`absolute -bottom-1 -right-1 h-4 w-4 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                isExpired
                  ? "bg-rose-500"
                  : isRunning
                  ? "bg-emerald-500 animate-pulse"
                  : "bg-slate-400 dark:bg-slate-600"
              }`}
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-ink">{account.label}</h2>
              {account.profile && (
                <span className="rounded-md bg-sky-500/12 px-2 py-0.5 text-xs font-semibold text-sky-600 dark:text-sky-300">
                  LV{account.profile.level}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  account.authStatus === "valid"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : account.authStatus === "expired"
                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                    : "surface-subtle text-muted"
                }`}
              >
                {account.authStatus === "valid"
                  ? "已登录"
                  : account.authStatus === "expired"
                  ? "已失效"
                  : "校验中"}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-muted">
              {account.profile ? `UID ${account.profile.uid}` : "待验证"} · 房间{" "}
              {effectiveRoomIds.join(", ") || "未设"} ·{" "}
              {account.useGlobalConfig ? "跟随主页参数" : "独立参数"}
            </p>
          </div>
        </div>

        {/* Direct Icon Controls + Primary Start/Stop */}
        <div className="flex flex-wrap items-center gap-2">
          <TopIconBtn
            icon={<QrCode className="h-4 w-4 text-pink-500" />}
            title="更新扫码登录"
            onClick={onReauth}
          />
          <TopIconBtn
            icon={
              isVerifying ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )
            }
            title={isVerifying ? "正在校验登录状态..." : "校验登录状态"}
            disabled={isVerifying}
            onClick={onVerify}
          />
          <TopIconBtn
            icon={<Sliders className="h-4 w-4" />}
            title="账号独立设置"
            active={showConfig}
            onClick={() => setShowConfig((v) => !v)}
          />
          <TopIconBtn
            icon={<Trash2 className="h-4 w-4 text-rose-500" />}
            title="移除该账号"
            onClick={() => setConfirmRemove(true)}
          />

          {isRunning || isStopping ? (
            <button
              type="button"
              disabled={isStopping || isToggling}
              onClick={onStop}
              className="ml-1 inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-600 active:scale-95 disabled:opacity-50 cursor-pointer"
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
              onClick={onStart}
              className="ml-1 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-5 py-2 text-sm font-semibold text-white shadow-md shadow-pink-500/20 transition hover:brightness-105 active:scale-95 disabled:opacity-40 cursor-pointer"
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
      </div>

      {/* Collapsible Per-Account Config */}
      {showConfig && (
        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-ink">账号独立设置</h3>
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="text-sm text-muted hover:text-ink cursor-pointer"
            >
              收起
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-sub">
                备注名称
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="surface-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-sub">
                备注说明
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="例如：守望先锋掉宝大号"
                className="surface-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="surface-subtle flex flex-wrap items-center gap-5 rounded-xl p-3.5">
            <label className="flex items-center gap-2 text-sm font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={useGlobal}
                onChange={(e) => setUseGlobal(e.target.checked)}
                className="h-4 w-4 accent-pink-500"
              />
              跟随主页共享的房间号、任务 ID 与线程数
            </label>

            <div className="flex items-center gap-2 text-sm text-sub">
              <span>自动领奖：</span>
              <select
                value={autoClaimMode}
                onChange={(e) =>
                  setAutoClaimMode(e.target.value as "global" | "on" | "off")
                }
                className="surface-input rounded-lg px-3 py-1 text-sm"
              >
                <option value="global">
                  跟随主页 ({globalConfig.autoClaimRewards ? "开" : "关"})
                </option>
                <option value="on">强制开启</option>
                <option value="off">强制关闭</option>
              </select>
            </div>
          </div>

          {!useGlobal && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-sub">
                  独立直播间号
                </label>
                <input
                  type="text"
                  value={roomsText}
                  onChange={(e) => setRoomsText(e.target.value)}
                  className="surface-input w-full rounded-xl px-3.5 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 flex items-center justify-between text-sm font-medium text-sub">
                  <span>并发线程数</span>
                  <strong className="font-mono text-base text-pink-500 tabular-nums">
                    {threadCount}
                  </strong>
                </label>
                <input
                  type="range"
                  min={1}
                  max={128}
                  value={threadCount}
                  onChange={(e) => setThreadCount(Number(e.target.value))}
                  className="mt-2 w-full accent-pink-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1.5 block text-sm font-medium text-sub">
                  独立任务 ID
                </label>
                <input
                  type="text"
                  value={tasksText}
                  onChange={(e) => setTasksText(e.target.value)}
                  className="surface-input w-full rounded-xl px-3.5 py-2 font-mono text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveConfig}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              保存设置
            </button>
          </div>
        </div>
      )}

      {/* Alerts */}
      {runtime.errorMessage && (
        <div className="flex items-center gap-2.5 rounded-xl bg-rose-500/12 px-4 py-3 text-sm font-medium text-rose-600 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{runtime.errorMessage}</span>
        </div>
      )}

      {runtime.zeroGrowthWarning && (
        <div className="flex items-center gap-2.5 rounded-xl bg-amber-500/12 px-4 py-3 text-sm font-medium text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            心跳正常但时长暂未增长：请确认直播间是否开播，或是否触发平台风控（建议静置 30 分钟后调低线程数重试）。
          </span>
        </div>
      )}

      {/* Always-Visible Telemetry & Trend Chart Row */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="surface-card flex flex-col justify-between rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-bold text-ink">
              <HeartPulse className="h-4 w-4 text-pink-500" />
              会话状态
            </span>
            <span className="text-xs tabular-nums text-muted">
              {runtime.lastTaskSyncAt ? `同步于 ${runtime.lastTaskSyncAt}` : "未同步"}
            </span>
          </div>

          <div className="mt-4 flex items-center gap-5">
            <ProgressRing
              percent={stats.overallPercent}
              size={84}
              strokeWidth={7}
              sublabel="总进度"
            />
            <div className="flex-1 space-y-3">
              <div>
                <div className="flex justify-between text-xs text-muted">
                  <span>活跃会话</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {runtime.activeSessions}/{runtime.targetSessions} ({rampPct}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#fb7299] to-[#00aeec] transition-all duration-500"
                    style={{ width: `${rampPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="surface-subtle rounded-xl px-3 py-2">
                  <span className="block text-xs text-muted">心跳成功/失败</span>
                  <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {runtime.totalHeartbeatsOk}
                  </span>
                  <span className="mx-1 text-muted">/</span>
                  <span className="text-sm font-bold tabular-nums text-rose-500">
                    {runtime.totalHeartbeatsErr}
                  </span>
                </div>
                <div className="surface-subtle rounded-xl px-3 py-2">
                  <span className="block text-xs text-muted">
                    {globalConfig.developerMode ? "倍率 / RTT" : "实时倍率"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    {runtime.avgSpeedMultiplier > 0
                      ? `${runtime.avgSpeedMultiplier.toFixed(1)}x`
                      : "--"}
                    {globalConfig.developerMode && (
                      <span className="ml-1 text-xs font-mono text-muted">
                        {runtime.avgLatencyMs}ms
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5 shadow-xs xl:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-bold text-ink">
              <Activity className="h-4 w-4 text-sky-500" />
              实时有效时长趋势
            </span>
            <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              本次增量：{formatDurationZh(runtime.totalWatchGainedSecs)}
            </span>
          </div>
          <WatchSparkline history={runtime.history} height={104} />
        </div>
      </div>

      {/* Live Rooms */}
      {runtime.rooms.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {runtime.rooms.map((r) => (
            <div
              key={r.roomId}
              className="surface-card flex items-center justify-between gap-3 rounded-xl px-4 py-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      r.liveStatus === 1
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "surface-subtle text-muted"
                    }`}
                  >
                    <Radio className="h-3 w-3" />
                    {r.liveStatus === 1 ? "开播中" : "未开播"}
                  </span>
                  <span className="font-mono text-sm font-bold text-ink">
                    {r.roomId}
                  </span>
                  {r.uname && (
                    <span className="truncate text-sm text-muted">
                      {r.uname}
                    </span>
                  )}
                </div>
                {r.title && (
                  <p className="mt-1 truncate text-sm text-sub">{r.title}</p>
                )}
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

      {/* Collapsible Drop Task Milestones Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-ink">掉宝任务</h3>
            <p className="text-sm text-muted">
              达标 {stats.completedMilestones}/{stats.totalMilestones} · 已领{" "}
              {stats.claimedMilestones} · 待领 {stats.claimableMilestones}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <TopIconBtn
              icon={<Sparkles className="h-4 w-4 text-pink-500" />}
              title="自动发现活动任务"
              onClick={onOpenDiscover}
            />
            <TopIconBtn
              icon={
                <RefreshCw
                  className={`h-4 w-4 ${isRefreshing ? "animate-spin text-sky-500" : ""}`}
                />
              }
              title={isRefreshing ? "刷新中..." : "立即刷新任务进度"}
              disabled={isRefreshing}
              onClick={onRefreshTasks}
            />
            <button
              type="button"
              disabled={isClaiming}
              onClick={() => onClaimTasks(undefined)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition active:scale-95 disabled:opacity-60 cursor-pointer ${
                stats.claimableMilestones > 0 || isClaiming
                  ? "bg-gradient-to-r from-amber-500 to-pink-500 text-white shadow-sm hover:brightness-105"
                  : "surface-card text-sub hover:text-ink"
              }`}
            >
              {isClaiming ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  领取中...
                </>
              ) : (
                <>
                  <Gift className="h-4 w-4" />
                  一键领取
                </>
              )}
            </button>
          </div>
        </div>

        <TaskMilestoneBoard
          tasks={runtime.tasks}
          speedMultiplier={runtime.avgSpeedMultiplier}
          claimingIds={claimingIds}
          accountClaiming={isClaiming}
          onClaimTask={(ids) => onClaimTasks(ids)}
        />
      </div>

      {/* Delete Account Confirmation Modal */}
      <ConfirmModal
        open={confirmRemove}
        title="确认删除该账号？"
        description={`确定要移除账号「${account.label}」${
          account.profile ? `（UID ${account.profile.uid}）` : ""
        }吗？将会停止该账号正在运行的挂机连接，并清除本地保存的加密登录凭据，此操作不可撤销。`}
        confirmLabel="确认移除账号"
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          onRemove();
        }}
      />
    </div>
  );
};

const TopIconBtn: React.FC<{
  icon: React.ReactNode;
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon, title, active, disabled, onClick }) => (
  <Tooltip label={title} placement="bottom">
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-95 disabled:opacity-50 cursor-pointer ${
        active
          ? "border-sky-500/60 bg-sky-500/12 text-sky-600 dark:text-sky-300"
          : "border-soft surface-subtle text-sub hover:border-slate-300 hover:text-ink dark:hover:border-slate-600"
      }`}
    >
      {icon}
    </button>
  </Tooltip>
);
