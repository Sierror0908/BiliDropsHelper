import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gift,
  Loader2,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  User,
  Users,
  Zap,
} from "lucide-react";
import { api } from "../api";
import type {
  AccountRuntimeSnapshot,
  AccountSummary,
  GlobalConfig,
} from "../types";
import {
  buildVisualTaskGroups,
  calcPercent,
  computeTaskStats,
  formatDurationZh,
  formatMinutesCompact,
  getRuntimeOrIdle,
} from "../utils/format";
import { ProgressRing, WatchSparkline } from "./ProgressVisuals";
import { Tooltip } from "./Tooltip";

interface OverviewDashboardProps {
  config: GlobalConfig;
  accounts: AccountSummary[];
  runtimes: Record<string, AccountRuntimeSnapshot>;
  refreshingAll: boolean;
  claimingAll: boolean;
  togglingAll: boolean;
  refreshingAccounts: Set<string>;
  claimingAccounts: Set<string>;
  togglingAccounts: Set<string>;
  onConfigSaved: (config: GlobalConfig) => void;
  onStartAll: () => void;
  onStopAll: () => void;
  onRefreshAll: () => void;
  onClaimAll: () => void;
  onOpenAddAccount: () => void;
  onOpenDiscoverGlobal: () => void;
  onSelectAccount: (accountId: string) => void;
  onStartAccount: (accountId: string) => void;
  onStopAccount: (accountId: string) => void;
  onRefreshAccount: (accountId: string) => void;
  onClaimAccount: (accountId: string) => void;
  onReauthAccount: (account: AccountSummary) => void;
  onNotify: (msg: string, kind?: "info" | "error") => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  config,
  accounts,
  runtimes,
  refreshingAll,
  claimingAll,
  togglingAll,
  refreshingAccounts,
  claimingAccounts,
  togglingAccounts,
  onConfigSaved,
  onStartAll,
  onStopAll,
  onRefreshAll,
  onClaimAll,
  onOpenAddAccount,
  onOpenDiscoverGlobal,
  onSelectAccount,
  onStartAccount,
  onStopAccount,
  onRefreshAccount,
  onClaimAccount,
  onReauthAccount,
  onNotify,
}) => {
  const [roomsText, setRoomsText] = useState(config.sharedRoomIds.join(", "));
  const [tasksText, setTasksText] = useState(config.sharedTaskIds.join(", "));
  const [threadCount, setThreadCount] = useState(config.defaultThreadCount);
  const [refreshSecs, setRefreshSecs] = useState(config.taskQueryIntervalSeconds);
  const [staggerMs, setStaggerMs] = useState(config.staggerMs);
  const [autoClaim, setAutoClaim] = useState(config.autoClaimRewards);
  const [savingParams, setSavingParams] = useState(false);

  // Expanded by default so core parameters are immediately accessible on Home!
  const [paramsExpanded, setParamsExpanded] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Collapsible per-card drop task list (collapsed by default so cards stay clean!)
  const [expandedTaskCards, setExpandedTaskCards] = useState<Set<string>>(
    new Set()
  );

  useEffect(() => {
    setRoomsText(config.sharedRoomIds.join(", "));
    setTasksText(config.sharedTaskIds.join(", "));
    setThreadCount(config.defaultThreadCount);
    setRefreshSecs(config.taskQueryIntervalSeconds);
    setStaggerMs(config.staggerMs);
    setAutoClaim(config.autoClaimRewards);
  }, [config]);

  const toggleCardTasks = (accId: string) => {
    setExpandedTaskCards((prev) => {
      const next = new Set(prev);
      if (next.has(accId)) next.delete(accId);
      else next.add(accId);
      return next;
    });
  };

  const isDirty =
    roomsText.trim() !== config.sharedRoomIds.join(", ") ||
    tasksText.trim() !== config.sharedTaskIds.join(", ") ||
    threadCount !== config.defaultThreadCount ||
    refreshSecs !== config.taskQueryIntervalSeconds ||
    staggerMs !== config.staggerMs ||
    autoClaim !== config.autoClaimRewards;

  const handleSaveInlineParams = async () => {
    setSavingParams(true);
    try {
      const parsedRooms = await api.parseRoomIds(roomsText);
      const parsedTasks = await api.parseTaskIds(tasksText);
      const updated = await api.updateGlobalConfig({
        ...config,
        sharedRoomIds: parsedRooms,
        sharedTaskIds: parsedTasks,
        defaultThreadCount: threadCount,
        taskQueryIntervalSeconds: Math.max(3, Number(refreshSecs) || 5),
        staggerMs: Math.max(0, Number(staggerMs) || 0),
        autoClaimRewards: autoClaim,
      });
      onConfigSaved(updated);
      onNotify("挂机参数已保存并立即生效");
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setSavingParams(false);
    }
  };

  const runtimeList = accounts.map((a) => getRuntimeOrIdle(runtimes, a.id));
  const runningAccounts = runtimeList.filter(
    (r) => r.status === "running" || r.status === "starting"
  ).length;
  const totalActiveSessions = runtimeList.reduce(
    (sum, r) => sum + r.activeSessions,
    0
  );
  const totalTargetSessions = runtimeList.reduce(
    (sum, r) => sum + r.targetSessions,
    0
  );
  const totalWatchSecs = runtimeList.reduce(
    (sum, r) => sum + r.totalWatchGainedSecs,
    0
  );
  const activeSpeeds = runtimeList
    .map((r) => r.avgSpeedMultiplier)
    .filter((s) => s > 0);
  const avgSpeed =
    activeSpeeds.length > 0
      ? activeSpeeds.reduce((a, b) => a + b, 0) / activeSpeeds.length
      : 0;

  const aggStats = runtimeList.reduce(
    (acc, rt) => {
      const s = computeTaskStats(rt.tasks);
      acc.total += s.totalMilestones;
      acc.completed += s.completedMilestones;
      acc.claimed += s.claimedMilestones;
      acc.claimable += s.claimableMilestones;
      return acc;
    },
    { total: 0, completed: 0, claimed: 0, claimable: 0 }
  );

  const anyRunning = runningAccounts > 0;

  return (
    <div className="space-y-5">
      {/* Header + Primary Icon/Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight text-ink">挂机主页</h2>

        <div className="flex items-center gap-2">
          <IconBtn
            icon={
              <RefreshCw
                className={`h-4 w-4 ${refreshingAll ? "animate-spin text-sky-500" : ""}`}
              />
            }
            title={refreshingAll ? "正在刷新全部进度..." : "刷新全部账号进度"}
            disabled={refreshingAll || accounts.length === 0}
            onClick={onRefreshAll}
          />
          <IconBtn
            icon={
              claimingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gift className="h-4 w-4" />
              )
            }
            title={claimingAll ? "正在领取全部奖励..." : "全账号一键领奖"}
            badge={
              !claimingAll && aggStats.claimable > 0
                ? aggStats.claimable
                : undefined
            }
            highlight={aggStats.claimable > 0 || claimingAll}
            disabled={claimingAll || accounts.length === 0}
            onClick={onClaimAll}
          />

          {anyRunning ? (
            <button
              type="button"
              disabled={togglingAll}
              onClick={onStopAll}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-600 active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              {togglingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Square className="h-4 w-4 fill-current" />
              )}
              {togglingAll ? "停止中..." : "全部停止"}
            </button>
          ) : (
            <button
              type="button"
              disabled={togglingAll || accounts.length === 0}
              onClick={onStartAll}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-5 py-2 text-sm font-semibold text-white shadow-md shadow-pink-500/20 transition hover:brightness-105 active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              {togglingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              {togglingAll ? "启动中..." : "全部开始挂机"}
            </button>
          )}
        </div>
      </div>

      {/* Inline Mining Parameters (Expanded by default, collapsible) */}
      <section className="surface-card rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => setParamsExpanded((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
          >
            <Sliders className="h-4 w-4 shrink-0 text-pink-500" />
            <span className="text-base font-bold text-ink">挂机参数</span>
            {!paramsExpanded && (
              <span className="truncate text-sm text-muted">
                房间 {config.sharedRoomIds.join(", ") || "未设"} ·{" "}
                {config.sharedTaskIds.length} 个任务 · {config.defaultThreadCount}{" "}
                线程 · {config.taskQueryIntervalSeconds}s 刷新
              </span>
            )}
            {isDirty && (
              <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-300">
                未保存
              </span>
            )}
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenDiscoverGlobal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-pink-500/12 px-3 py-1.5 text-xs font-semibold text-pink-600 transition hover:bg-pink-500/20 dark:text-pink-300 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              发现任务
            </button>
            <Tooltip label={paramsExpanded ? "收起参数" : "展开参数"} placement="bottom">
              <button
                type="button"
                onClick={() => setParamsExpanded((v) => !v)}
                className="surface-subtle flex h-8 w-8 items-center justify-center rounded-lg text-sub hover:text-ink cursor-pointer"
              >
                {paramsExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </Tooltip>
          </div>
        </div>

        {paramsExpanded && (
          <div className="border-t border-soft px-4 py-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-sm font-semibold text-sub">
                  直播间号
                </label>
                <input
                  type="text"
                  value={roomsText}
                  onChange={(e) => setRoomsText(e.target.value)}
                  placeholder="例如 23612045，支持粘贴链接"
                  className="surface-input w-full rounded-xl px-3.5 py-2 font-mono text-sm"
                />
              </div>

              <div className="lg:col-span-8">
                <label className="mb-1.5 block text-sm font-semibold text-sub">
                  掉宝任务 ID（支持直接粘贴 totalv2 链接）
                </label>
                <input
                  type="text"
                  value={tasksText}
                  onChange={(e) => setTasksText(e.target.value)}
                  placeholder="点击上方「发现任务」自动获取，或手动粘贴 task_ids"
                  className="surface-input w-full rounded-xl px-3.5 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="font-semibold text-sub">
                    并发线程数{" "}
                    <span className="text-xs font-normal text-muted">
                      (推荐 60~80)
                    </span>
                  </span>
                  <span className="font-mono text-base font-bold text-pink-500 tabular-nums">
                    {threadCount}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={128}
                  value={threadCount}
                  onChange={(e) => setThreadCount(Number(e.target.value))}
                  className="h-2 w-full accent-pink-500 cursor-pointer"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="mb-1.5 block text-sm font-semibold text-sub">
                  刷新间隔 (秒)
                </label>
                <input
                  type="number"
                  min={3}
                  max={600}
                  value={refreshSecs}
                  onChange={(e) => setRefreshSecs(Number(e.target.value))}
                  className="surface-input w-full rounded-xl px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-6">
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm font-medium text-sub cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoClaim}
                      onChange={(e) => setAutoClaim(e.target.checked)}
                      className="h-4 w-4 rounded accent-pink-500"
                    />
                    达标自动领奖
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="text-xs font-medium text-muted hover:text-ink cursor-pointer"
                  >
                    {showAdvanced ? "隐藏高级" : "高级选项"}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={savingParams || !isDirty}
                  onClick={handleSaveInlineParams}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                    isDirty
                      ? "bg-sky-500 text-white shadow-sm hover:bg-sky-600"
                      : "surface-subtle text-muted cursor-default"
                  }`}
                >
                  {savingParams ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {isDirty ? "应用修改" : "已同步"}
                </button>
              </div>
            </div>

            {(showAdvanced || config.developerMode) && (
              <div className="surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sub">
                    <span className="font-medium">建连错峰 (ms)</span>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      step={50}
                      value={staggerMs}
                      onChange={(e) => setStaggerMs(Number(e.target.value))}
                      className="surface-input w-24 rounded-lg px-2.5 py-1 text-sm tabular-nums"
                    />
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[0, 200, 400, 1000].map((ms) => (
                      <button
                        key={ms}
                        type="button"
                        onClick={() => setStaggerMs(ms)}
                        className={`rounded-lg px-2 py-1 text-xs font-semibold transition cursor-pointer ${
                          staggerMs === ms
                            ? "bg-pink-500 text-white"
                            : "surface-card text-muted hover:text-ink"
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

      {/* Unified Stat Bar */}
      <div className="surface-card grid grid-cols-2 divide-y divide-soft rounded-2xl shadow-xs sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <CompactStat
          label="运行账号"
          value={`${runningAccounts} / ${accounts.length}`}
        />
        <CompactStat
          label="活跃会话"
          value={
            totalTargetSessions > 0
              ? `${totalActiveSessions} / ${totalTargetSessions}`
              : String(totalActiveSessions)
          }
        />
        <CompactStat
          label="本次时长"
          value={formatDurationZh(totalWatchSecs)}
          accent={avgSpeed > 0 ? `${avgSpeed.toFixed(1)}x` : undefined}
        />
        <CompactStat
          label="掉宝进度"
          value={
            aggStats.total > 0
              ? `${aggStats.completed} / ${aggStats.total}`
              : "--"
          }
          accent={
            aggStats.claimable > 0
              ? `${aggStats.claimable} 待领`
              : aggStats.claimed > 0
              ? `${aggStats.claimed} 已领`
              : undefined
          }
        />
      </div>

      {/* Multi-Account Cards */}
      {accounts.length === 0 ? (
        <div className="surface-card flex flex-col items-center justify-center rounded-3xl border-dashed px-6 py-16 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-pink-500/12">
            <Users className="h-8 w-8 text-pink-500" />
          </div>
          <h3 className="text-lg font-bold text-ink">还没有添加 B 站账号</h3>
          <p className="mt-1.5 max-w-md text-sm text-muted">
            支持多账号同时挂机、扫码自动保存免重扫，也可以一键导入旧版 config.json。
          </p>
          <button
            type="button"
            onClick={onOpenAddAccount}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-pink-500/20 transition hover:brightness-105 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            添加首个账号
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {accounts.map((acc) => {
            const rt = getRuntimeOrIdle(runtimes, acc.id);
            const stats = computeTaskStats(rt.tasks);
            const visualGroups = buildVisualTaskGroups(rt.tasks);
            const isRunning = rt.status === "running" || rt.status === "starting";
            const isExpired = acc.authStatus === "expired";
            const effectiveRooms = acc.useGlobalConfig
              ? config.sharedRoomIds
              : acc.roomIds;
            const tasksOpen = expandedTaskCards.has(acc.id);

            return (
              <div
                key={acc.id}
                className={`surface-card flex flex-col justify-between rounded-2xl p-5 shadow-xs transition ${
                  isExpired
                    ? "border-rose-400/60"
                    : isRunning
                    ? "border-sky-400/50 shadow-sm"
                    : "hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                {/* Account Header */}
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="flex min-w-0 flex-1 items-center gap-3.5 cursor-pointer"
                    onClick={() => onSelectAccount(acc.id)}
                  >
                    <div className="relative shrink-0">
                      {acc.profile?.avatarDataUrl ? (
                        <img
                          src={acc.profile.avatarDataUrl}
                          alt={acc.label}
                          className="h-12 w-12 rounded-full object-cover ring-2 ring-slate-200 dark:ring-slate-700"
                        />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-200 text-slate-500 dark:bg-slate-800">
                          <User className="h-6 w-6" />
                        </div>
                      )}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                          isExpired
                            ? "bg-rose-500"
                            : isRunning
                            ? "bg-emerald-500 animate-pulse"
                            : "bg-slate-400 dark:bg-slate-600"
                        }`}
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="truncate text-base font-bold text-ink hover:text-pink-500 transition">
                          {acc.label}
                        </h4>
                        {rt.rooms[0] && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${
                              rt.rooms[0].liveStatus === 1
                                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                                : "surface-subtle text-muted"
                            }`}
                          >
                            <Radio className="h-3 w-3" />
                            {rt.rooms[0].liveStatus === 1 ? "开播中" : "未开播"}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums">
                        <span>房间 {effectiveRooms.join(", ") || "未设"}</span>
                        {isRunning && (
                          <>
                            <span className="font-semibold text-sky-600 dark:text-sky-400">
                              {rt.activeSessions}/{rt.targetSessions} 会话
                            </span>
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              +{formatDurationZh(rt.totalWatchGainedSecs)}
                            </span>
                            {rt.avgSpeedMultiplier > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600 dark:text-amber-400">
                                <Zap className="h-3 w-3" />
                                {rt.avgSpeedMultiplier.toFixed(1)}x
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className="cursor-pointer"
                    onClick={() => onSelectAccount(acc.id)}
                  >
                    <ProgressRing
                      percent={stats.overallPercent}
                      size={56}
                      strokeWidth={5}
                      sublabel={
                        stats.totalMilestones > 0
                          ? `${stats.completedMilestones}/${stats.totalMilestones}`
                          : "无任务"
                      }
                    />
                  </div>
                </div>

                {/* Live Watch-Time Trend Sparkline (Restored!) */}
                {(isRunning || rt.history.length >= 2) && (
                  <div className="mt-3">
                    <WatchSparkline history={rt.history} height={48} compact />
                  </div>
                )}

                {/* Developer Mode Live Benchmark Telemetry Strip */}
                {config.developerMode && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-dashed border-sky-500/40 bg-sky-500/[0.06] px-3 py-1.5 font-mono text-xs text-sub tabular-nums">
                    <span className="font-bold text-sky-600 dark:text-sky-400">
                      DEV
                    </span>
                    <span>错峰 {config.staggerMs}ms</span>
                    <span>RTT {rt.avgLatencyMs}ms</span>
                    <span>
                      心跳 {rt.totalHeartbeatsOk}✓ / {rt.totalHeartbeatsErr}✗
                    </span>
                    <span>
                      错误率{" "}
                      {rt.totalHeartbeatsOk + rt.totalHeartbeatsErr > 0
                        ? (
                            (rt.totalHeartbeatsErr /
                              (rt.totalHeartbeatsOk + rt.totalHeartbeatsErr)) *
                            100
                          ).toFixed(1)
                        : "0.0"}
                      %
                    </span>
                  </div>
                )}

                {/* Collapsible Drop Tasks Summary inside Account Card */}
                {visualGroups.length > 0 && (
                  <div className="mt-3 rounded-xl border border-soft surface-subtle px-3 py-2">
                    <button
                      type="button"
                      onClick={() => toggleCardTasks(acc.id)}
                      className="flex w-full items-center justify-between text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Gift className="h-3.5 w-3.5 text-pink-500" />
                        掉宝任务 ({visualGroups.length} 组 · 达标{" "}
                        {stats.completedMilestones}/{stats.totalMilestones})
                      </span>
                      <span className="inline-flex items-center gap-1 text-muted">
                        {tasksOpen ? "收起" : "展开"}
                        {tasksOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </span>
                    </button>

                    {tasksOpen && (
                      <div className="mt-2.5 space-y-2 border-t border-soft pt-2.5">
                        {visualGroups.map((g) => {
                          const pct = calcPercent(g.curValue, g.maxLimit);
                          const allClaimed = g.milestones.every((m) => m.isClaimed);
                          const claimableCount = g.milestones.filter(
                            (m) => m.isCompleted && !m.isClaimed
                          ).length;
                          return (
                            <div key={g.key}>
                              <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-medium text-ink">
                                  {g.title}
                                </span>
                                <span className="shrink-0 font-semibold tabular-nums text-muted">
                                  {allClaimed ? (
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      ✓ 已领取
                                    </span>
                                  ) : claimableCount > 0 ? (
                                    <span className="text-amber-600 dark:text-amber-400">
                                      {claimableCount} 可领
                                    </span>
                                  ) : (
                                    `${formatMinutesCompact(g.curValue)}/${formatMinutesCompact(g.maxLimit)} (${pct}%)`
                                  )}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    allClaimed
                                      ? "bg-emerald-500"
                                      : "bg-gradient-to-r from-[#fb7299] to-[#00aeec]"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {rt.zeroGrowthWarning && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    心跳正常但时长暂未增长，请留意直播间开播状态或风控
                  </div>
                )}

                {isExpired && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-rose-500/12 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      登录已失效
                    </span>
                    <button
                      type="button"
                      onClick={() => onReauthAccount(acc)}
                      className="rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
                    >
                      重新扫码
                    </button>
                  </div>
                )}

                {/* Direct Icon Actions Footer (with crisp loading states!) */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-soft pt-3">
                  <div className="flex items-center gap-1.5">
                    <IconBtn
                      icon={
                        <RefreshCw
                          className={`h-4 w-4 ${
                            refreshingAccounts.has(acc.id)
                              ? "animate-spin text-sky-500"
                              : ""
                          }`}
                        />
                      }
                      title={
                        refreshingAccounts.has(acc.id)
                          ? "刷新中..."
                          : "刷新任务进度"
                      }
                      disabled={refreshingAccounts.has(acc.id)}
                      onClick={() => onRefreshAccount(acc.id)}
                    />
                    <IconBtn
                      icon={
                        claimingAccounts.has(acc.id) ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Gift className="h-4 w-4" />
                        )
                      }
                      title={
                        claimingAccounts.has(acc.id)
                          ? "正在领取奖励..."
                          : stats.claimableMilestones > 0
                          ? `领取 ${stats.claimableMilestones} 个可领奖励`
                          : "检查并领取奖励"
                      }
                      badge={
                        !claimingAccounts.has(acc.id) &&
                        stats.claimableMilestones > 0
                          ? stats.claimableMilestones
                          : undefined
                      }
                      highlight={
                        stats.claimableMilestones > 0 ||
                        claimingAccounts.has(acc.id)
                      }
                      disabled={claimingAccounts.has(acc.id)}
                      onClick={() => onClaimAccount(acc.id)}
                    />
                    <IconBtn
                      icon={<QrCode className="h-4 w-4" />}
                      title="更新扫码登录"
                      onClick={() => onReauthAccount(acc)}
                    />
                    <IconBtn
                      icon={<ExternalLink className="h-4 w-4" />}
                      title="进入账号详情"
                      onClick={() => onSelectAccount(acc.id)}
                    />

                    {stats.totalMilestones > 0 &&
                      stats.claimedMilestones === stats.totalMilestones && (
                        <span className="ml-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          已领完
                        </span>
                      )}
                  </div>

                  <button
                    type="button"
                    disabled={isExpired || togglingAccounts.has(acc.id)}
                    onClick={() =>
                      isRunning
                        ? onStopAccount(acc.id)
                        : onStartAccount(acc.id)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-sm font-semibold transition active:scale-95 disabled:opacity-50 cursor-pointer ${
                      isRunning
                        ? "bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 dark:text-rose-300"
                        : "bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                    }`}
                  >
                    {togglingAccounts.has(acc.id) ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {isRunning ? "停止中" : "启动中"}
                      </>
                    ) : isRunning ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current" /> 停止
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" /> 启动
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const CompactStat: React.FC<{
  label: string;
  value: string;
  accent?: string;
}> = ({ label, value, accent }) => (
  <div className="px-4 py-3.5">
    <div className="text-xs font-medium text-muted">{label}</div>
    <div className="mt-1 flex items-baseline gap-2">
      <span className="text-xl font-bold tracking-tight text-ink tabular-nums">
        {value}
      </span>
      {accent && (
        <span className="rounded-md bg-pink-500/12 px-1.5 py-0.5 text-xs font-semibold text-pink-600 dark:text-pink-300 tabular-nums">
          {accent}
        </span>
      )}
    </div>
  </div>
);

const IconBtn: React.FC<{
  icon: React.ReactNode;
  title: string;
  badge?: number;
  highlight?: boolean;
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon, title, badge, highlight, disabled, onClick }) => (
  <Tooltip label={title}>
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-95 disabled:opacity-50 cursor-pointer ${
        highlight
          ? "border-amber-400/60 bg-amber-500 text-white shadow-xs hover:bg-amber-600"
          : "border-soft surface-subtle text-sub hover:border-slate-300 hover:text-ink dark:hover:border-slate-600"
      }`}
    >
      {icon}
      {badge !== undefined && badge > 0 && (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  </Tooltip>
);
