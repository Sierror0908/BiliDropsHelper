import React, { memo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Gift,
  Loader2,
  Play,
  QrCode,
  RefreshCw,
  Square,
  Zap,
} from "lucide-react";
import type { AccountActions } from "../../App";
import type { AccountRuntimeSnapshot, AccountSummary } from "../../types";
import {
  buildVisualTaskGroups,
  calcPercent,
  computeTaskStats,
  formatDurationZh,
  formatMinutesCompact,
  getAccountStatus,
  isRuntimeActive,
} from "../../utils/format";
import { ProgressRing, WatchSparkline } from "../ProgressVisuals";
import { Avatar, IconButton, ProgressBar, StatusPill } from "../ui";

interface AccountCardProps {
  account: AccountSummary;
  runtime: AccountRuntimeSnapshot;
  /** Pre-joined room list (string keeps memo comparisons cheap). */
  roomsLabel: string;
  developerMode: boolean;
  staggerMs: number;
  isRefreshing: boolean;
  isClaiming: boolean;
  isToggling: boolean;
  actions: AccountActions;
}

/**
 * One account on the home grid. Memoized: with event coalescing an update for
 * account A no longer re-renders the cards of B, C, …
 */
export const AccountCard = memo(function AccountCard({
  account: acc,
  runtime: rt,
  roomsLabel,
  developerMode,
  staggerMs,
  isRefreshing,
  isClaiming,
  isToggling,
  actions,
}: AccountCardProps) {
  const [tasksOpen, setTasksOpen] = useState(false);
  const status = getAccountStatus(acc.authStatus, rt);
  const stats = computeTaskStats(rt.tasks);
  const groups = buildVisualTaskGroups(rt.tasks);
  const isRunning = isRuntimeActive(rt);
  const isStopping = rt.status === "stopping";
  const isExpired = status.key === "expired";
  const room = rt.rooms[0];
  const allClaimed = stats.totalMilestones > 0 && stats.claimedMilestones === stats.totalMilestones;
  const hbTotal = rt.totalHeartbeatsOk + rt.totalHeartbeatsErr;

  return (
    <article
      className={`card flex flex-col p-4 transition-[border-color,box-shadow] ${
        isExpired
          ? "!border-rose-400/50"
          : isRunning
          ? "!border-sky-400/45 dark:!border-sky-400/30"
          : ""
      }`}
      aria-label={`${acc.label}，${status.label}`}
    >
      {/* Header */}
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => actions.select(acc.id)}
          className="group flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
          aria-label={`查看 ${acc.label} 详情`}
        >
          <Avatar src={acc.profile?.avatarDataUrl} alt={acc.label} size={44} status={status.key} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h4 className="truncate text-[15px] font-bold text-ink transition group-hover:text-pink-500">
                {acc.label}
              </h4>
              <StatusPill status={status.key} label={status.label} />
            </div>
            <div className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-muted">
              <span className="truncate tabular-nums">房间 {roomsLabel || "未设"}</span>
              {room && (
                <span
                  className={`shrink-0 rounded px-1.5 py-px text-[11px] font-semibold ${
                    room.liveStatus === 1
                      ? "bg-rose-500/12 text-rose-600 dark:text-rose-300"
                      : "surface-subtle text-muted"
                  }`}
                >
                  {room.liveStatus === 1 ? "直播中" : "未开播"}
                </span>
              )}
              {!acc.useGlobalConfig && (
                <span className="shrink-0 rounded px-1.5 py-px text-[11px] font-semibold surface-subtle text-sub">
                  独立参数
                </span>
              )}
            </div>
          </div>
        </button>

        <ProgressRing
          percent={stats.overallPercent}
          size={52}
          strokeWidth={5}
          sublabel={
            stats.totalMilestones > 0
              ? `${stats.completedMilestones}/${stats.totalMilestones}`
              : "无任务"
          }
        />
      </div>

      {/* Live metrics */}
      {(isRunning || rt.totalWatchGainedSecs > 0) && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Metric label="会话" value={`${rt.activeSessions}/${rt.targetSessions}`} tone="text-sky-600 dark:text-sky-400" />
          <Metric label="本次时长" value={`+${formatDurationZh(rt.totalWatchGainedSecs)}`} tone="text-emerald-600 dark:text-emerald-400" />
          <Metric
            label="倍率"
            value={
              rt.avgSpeedMultiplier > 0 ? (
                <span className="inline-flex items-center gap-0.5">
                  <Zap className="h-3 w-3" />
                  {rt.avgSpeedMultiplier.toFixed(1)}x
                </span>
              ) : (
                "--"
              )
            }
            tone="text-amber-600 dark:text-amber-400"
          />
        </div>
      )}

      {(isRunning || rt.history.length >= 2) && (
        <div className="mt-3">
          <WatchSparkline history={rt.history} height={44} compact />
        </div>
      )}

      {developerMode && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-dashed border-sky-500/40 bg-sky-500/[0.06] px-3 py-1.5 font-mono text-xs text-sub tabular-nums">
          <span className="font-bold text-sky-600 dark:text-sky-400">DEV</span>
          <span>错峰 {staggerMs}ms</span>
          <span>RTT {rt.avgLatencyMs}ms</span>
          <span>
            心跳 {rt.totalHeartbeatsOk}✓ / {rt.totalHeartbeatsErr}✗
          </span>
          <span>
            错误率 {hbTotal > 0 ? ((rt.totalHeartbeatsErr / hbTotal) * 100).toFixed(1) : "0.0"}%
          </span>
        </div>
      )}

      {/* Drop tasks (collapsible) */}
      {groups.length > 0 && (
        <div className="mt-3 rounded-xl border border-soft">
          <button
            type="button"
            onClick={() => setTasksOpen((v) => !v)}
            aria-expanded={tasksOpen}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-sub hover-surface cursor-pointer"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {tasksOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
              )}
              <Gift className="h-3.5 w-3.5 shrink-0 text-pink-500" />
              <span className="truncate">
                掉宝任务 · {groups.length} 组 · 达标 {stats.completedMilestones}/{stats.totalMilestones}
              </span>
            </span>
            {stats.claimableMilestones > 0 ? (
              <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                {stats.claimableMilestones} 可领
              </span>
            ) : allClaimed ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                已领完
              </span>
            ) : null}
          </button>

          {tasksOpen && (
            <div className="space-y-2.5 border-t border-soft px-3 pb-3 pt-2.5">
              {groups.map((g) => {
                const pct = calcPercent(g.curValue, g.maxLimit);
                const groupClaimed = g.milestones.every((m) => m.isClaimed);
                const claimable = g.milestones.filter((m) => m.isCompleted && !m.isClaimed).length;
                return (
                  <div key={g.key}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-ink">{g.title}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-muted">
                        {groupClaimed ? (
                          <span className="text-emerald-600 dark:text-emerald-400">✓ 已领取</span>
                        ) : claimable > 0 ? (
                          <span className="text-amber-600 dark:text-amber-400">{claimable} 可领</span>
                        ) : (
                          `${formatMinutesCompact(g.curValue)}/${formatMinutesCompact(g.maxLimit)} · ${pct}%`
                        )}
                      </span>
                    </div>
                    <ProgressBar percent={pct} tone={groupClaimed ? "success" : "brand"} height={5} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Alerts */}
      {rt.errorMessage && !isExpired && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
          <span className="line-clamp-2 break-all">{rt.errorMessage}</span>
        </div>
      )}
      {rt.zeroGrowthWarning && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
          心跳正常但时长暂未增长，请留意直播间开播状态或风控
        </div>
      )}
      {isExpired && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            登录已失效，需要重新扫码
          </span>
          <button type="button" onClick={() => actions.reauth(acc)} className="btn btn-danger btn-sm !h-7">
            <QrCode className="h-3.5 w-3.5" />
            重新扫码
          </button>
        </div>
      )}

      {/* Footer actions */}
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <div className="flex items-center gap-1.5">
          <IconButton
            size="sm"
            label={isRefreshing ? "刷新中..." : "刷新任务进度"}
            disabled={isRefreshing}
            onClick={() => actions.refresh(acc.id)}
            icon={<RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin text-sky-500" : ""}`} />}
          />
          {stats.claimableMilestones > 0 || isClaiming ? (
            <button
              type="button"
              disabled={isClaiming}
              onClick={() => actions.claim(acc.id)}
              className="btn btn-reward btn-sm"
            >
              {isClaiming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gift className="h-3.5 w-3.5" />}
              {isClaiming ? "领取中" : `领取 ${stats.claimableMilestones}`}
            </button>
          ) : (
            <IconButton
              size="sm"
              label="检查并领取奖励"
              onClick={() => actions.claim(acc.id)}
              icon={<Gift className="h-4 w-4" />}
            />
          )}
          {!isExpired && (
            <IconButton
              size="sm"
              label="更新扫码登录"
              onClick={() => actions.reauth(acc)}
              icon={<QrCode className="h-4 w-4" />}
            />
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => actions.select(acc.id)}
            className="btn btn-ghost btn-sm hidden sm:inline-flex"
          >
            详情
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={(isExpired && !isRunning) || isToggling || isStopping}
            onClick={() => (isRunning ? actions.stop(acc.id) : actions.start(acc.id))}
            className={`btn btn-sm min-w-[4.75rem] ${isRunning || isStopping ? "btn-soft-danger" : "btn-soft-success"}`}
          >
            {isToggling || isStopping ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {isRunning || isStopping ? "停止中" : "启动中"}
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
    </article>
  );
});

const Metric: React.FC<{ label: string; value: React.ReactNode; tone: string }> = ({
  label,
  value,
  tone,
}) => (
  <div className="surface-subtle min-w-0 rounded-lg px-2.5 py-1.5">
    <div className="text-[11px] text-muted">{label}</div>
    <div className={`truncate text-sm font-bold tabular-nums ${tone}`}>{value}</div>
  </div>
);
