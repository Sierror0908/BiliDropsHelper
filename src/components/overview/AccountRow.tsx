import { memo, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Gift,
  Loader2,
  Play,
  QrCode,
  RefreshCw,
  Square,
} from "lucide-react";
import type { AccountActions } from "../../App";
import { useAccountRuntime } from "../../store/appStore";
import type { AccountSummary } from "../../types";
import {
  buildVisualTaskGroups,
  calcPercent,
  computeTaskStats,
  estimateEta,
  formatMinutesCompact,
  getAccountStatus,
  isRuntimeActive,
} from "../../utils/format";
import { Avatar, IconButton, ProgressBar, StatusLabel } from "../ui";

/**
 * Container-query column template scoped to the account table card itself so the
 * 6-column table fits comfortably at 1080px (796px card) and never clips at minWidth (860px).
 */
export const OVERVIEW_GRID_COLS =
  "@[756px]:grid @[756px]:grid-cols-[minmax(120px,1.3fr)_86px_94px_minmax(100px,1.15fr)_114px_148px]";

interface AccountRowProps {
  account: AccountSummary;
  effectiveRoomIds: number[];
  developerMode: boolean;
  staggerMs: number;
  isRefreshing: boolean;
  isClaiming: boolean;
  isToggling: boolean;
  actions: AccountActions;
}

/**
 * High-legibility desktop table row with isolated per-account runtime subscription.
 */
export const AccountRow = memo(function AccountRow({
  account: acc,
  effectiveRoomIds,
  developerMode,
  staggerMs,
  isRefreshing,
  isClaiming,
  isToggling,
  actions,
}: AccountRowProps) {
  const rt = useAccountRuntime(acc.id);
  const [tasksOpen, setTasksOpen] = useState(false);

  const status = getAccountStatus(acc.authStatus, rt);
  const stats = computeTaskStats(rt.tasks);
  const groups = buildVisualTaskGroups(rt.tasks);
  const isRunning = isRuntimeActive(rt);
  const isStopping = rt.status === "stopping";
  const isExpired = status.key === "expired";
  const room = rt.rooms[0];
  const hbTotal = rt.totalHeartbeatsOk + rt.totalHeartbeatsErr;

  const eta = useMemo(() => {
    if (!isRunning || rt.avgSpeedMultiplier <= 0.1 || groups.length === 0) return null;
    let maxRemaining = 0;
    for (const g of groups) {
      const done = g.milestones.every((m) => m.isCompleted);
      if (!done) {
        maxRemaining = Math.max(maxRemaining, Math.max(0, g.maxLimit - g.curValue));
      }
    }
    return maxRemaining > 0 ? estimateEta(maxRemaining, rt.avgSpeedMultiplier) : null;
  }, [groups, isRunning, rt.avgSpeedMultiplier]);

  const roomPrimary =
    effectiveRoomIds.length === 0
      ? "—"
      : effectiveRoomIds.length === 1
      ? String(effectiveRoomIds[0])
      : `${effectiveRoomIds[0]} +${effectiveRoomIds.length - 1}`;

  const barTone =
    stats.totalMilestones > 0 && stats.claimedMilestones === stats.totalMilestones
      ? "success"
      : stats.claimableMilestones > 0 && !isRunning
      ? "warn"
      : isRunning
      ? "brand"
      : "ink";

  return (
    <div className="transition-colors hover:bg-[var(--bg-hover)]/45">
      <div
        className={`grid grid-cols-2 items-center gap-x-3 gap-y-2.5 px-4 py-3.5 ${OVERVIEW_GRID_COLS}`}
      >
        {/* Col 1: Account identity */}
        <button
          type="button"
          onClick={() => actions.select(acc.id)}
          className="group col-span-1 flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
          aria-label={`查看 ${acc.label} 详情`}
        >
          <Avatar src={acc.profile?.avatarDataUrl} alt={acc.label} size={34} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[14px] font-semibold text-ink transition group-hover:text-[#fb7299]">
                {acc.label}
              </span>
              {!acc.useGlobalConfig && (
                <span className="shrink-0 rounded border border-soft bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-sub">
                  独立
                </span>
              )}
            </div>
            {acc.profile?.uname && acc.profile.uname !== acc.label && (
              <div className="mt-0.5 truncate text-[12px] text-muted">{acc.profile.uname}</div>
            )}
          </div>
        </button>

        {/* Col 2: Soft semantic status pill */}
        <div className="flex items-center justify-end @[756px]:justify-start">
          <StatusLabel status={status.key} label={status.label} />
        </div>

        {/* Col 3: Target room parameter (monospace) */}
        <div className="order-3 min-w-0 text-left @[756px]:order-none">
          <div
            className="param-val truncate text-[13px] font-medium"
            title={effectiveRoomIds.join(", ") || undefined}
          >
            {roomPrimary}
          </div>
          {room && (
            <div
              className={`mt-0.5 text-[11.5px] ${
                room.liveStatus === 1
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-muted"
              }`}
            >
              {room.liveStatus === 1 ? "直播中" : "未开播"}
            </div>
          )}
        </div>

        {/* Col 4: Clear 6px progress bar + mono readout */}
        <div className="order-5 min-w-0 @[756px]:order-none">
          {stats.totalMilestones > 0 ? (
            <button
              type="button"
              onClick={() => setTasksOpen((v) => !v)}
              aria-expanded={tasksOpen}
              className="group block w-full text-left cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="param-val font-medium text-sub">
                  {stats.completedMilestones}/{stats.totalMilestones}
                  <span className="ml-1 font-sans text-[11.5px] font-normal text-muted">档</span>
                </span>
                <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-muted transition group-hover:text-ink">
                  {stats.overallPercent}%
                  {tasksOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </span>
              </div>
              <ProgressBar
                percent={stats.overallPercent}
                tone={barTone}
                height={6}
                className="mt-1.5"
              />
            </button>
          ) : (
            <span className="font-mono text-xs text-muted">—</span>
          )}
        </div>

        {/* Col 5: Speed & ETA telemetry (right-aligned mono) */}
        <div className="order-4 text-right @[756px]:order-none">
          {isRunning ? (
            <>
              <div className="param-val text-[13.5px] font-semibold">
                {rt.avgSpeedMultiplier > 0 ? `${rt.avgSpeedMultiplier.toFixed(1)}x` : "—"}
              </div>
              <div className="mt-0.5 truncate font-mono text-[11.5px] tabular-nums text-muted">
                {rt.activeSessions}/{rt.targetSessions}
                {eta ? ` · ${eta}` : ""}
              </div>
            </>
          ) : (
            <span className="font-mono text-xs text-muted">—</span>
          )}
        </div>

        {/* Col 6: Right-aligned semantic actions */}
        <div className="order-6 flex items-center justify-end gap-1.5 @[756px]:order-none">
          {isExpired ? (
            <button
              type="button"
              onClick={() => actions.reauth(acc)}
              className="btn btn-soft-danger btn-sm"
            >
              <QrCode className="h-3.5 w-3.5" />
              重新扫码
            </button>
          ) : (
            <>
              {stats.claimableMilestones > 0 || isClaiming ? (
                <button
                  type="button"
                  disabled={isClaiming}
                  onClick={() => actions.claim(acc.id)}
                  className="btn btn-reward btn-sm"
                >
                  {isClaiming ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Gift className="h-3.5 w-3.5" />
                  )}
                  {isClaiming ? "领取中" : `领 ${stats.claimableMilestones}`}
                </button>
              ) : (
                <IconButton
                  size="sm"
                  bordered
                  label="刷新进度"
                  disabled={isRefreshing}
                  onClick={() => actions.refresh(acc.id)}
                  icon={
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                    />
                  }
                />
              )}

              <button
                type="button"
                disabled={isToggling || isStopping}
                onClick={() => (isRunning ? actions.stop(acc.id) : actions.start(acc.id))}
                className={`btn btn-sm min-w-[4.25rem] ${
                  isRunning || isStopping ? "btn-soft-danger" : "btn-soft-success"
                }`}
              >
                {isToggling || isStopping ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isRunning ? (
                  <>
                    <Square className="h-2.5 w-2.5 fill-current" />
                    停止
                  </>
                ) : (
                  <>
                    <Play className="h-2.5 w-2.5 fill-current" />
                    启动
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Expandable nested task breakdown table */}
      {tasksOpen && groups.length > 0 && (
        <div className="surface-subtle border-t border-soft px-5 py-2.5 pl-14">
          <div className="divide-y divide-[var(--border-soft)]">
            {groups.map((g) => {
              const groupClaimed = g.milestones.every((m) => m.isClaimed);
              const groupCompleted = g.milestones.every((m) => m.isCompleted);
              const pct = groupCompleted ? 100 : calcPercent(g.curValue, g.maxLimit);
              const claimable = g.milestones.filter((m) => m.isCompleted && !m.isClaimed).length;
              return (
                <div
                  key={g.key}
                  className="grid grid-cols-[1fr_110px_86px_68px] items-center gap-4 py-2 text-[12.5px]"
                >
                  <span className="truncate font-medium text-sub">{g.title}</span>
                  <ProgressBar
                    percent={pct}
                    tone={groupClaimed ? "success" : claimable > 0 ? "warn" : "brand"}
                    height={5}
                  />
                  <span className="text-right font-mono text-[12px] tabular-nums text-muted">
                    {formatMinutesCompact(g.curValue)}/{formatMinutesCompact(g.maxLimit)}m
                  </span>
                  <span className="text-right text-[12px] tabular-nums">
                    {groupClaimed ? (
                      <span className="text-emerald-600 dark:text-emerald-400">已领完</span>
                    ) : claimable > 0 ? (
                      <span className="font-medium text-amber-600 dark:text-amber-400">
                        {claimable} 可领
                      </span>
                    ) : (
                      <span className="font-mono text-muted">{pct}%</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Inline alerts / dev metrics */}
      {rt.errorMessage && !isExpired && (
        <div className="flex items-center gap-2 border-t border-soft bg-rose-500/[0.06] px-4 py-2 pl-14 text-[12.5px] text-rose-600 dark:text-rose-300">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{rt.errorMessage}</span>
        </div>
      )}
      {rt.zeroGrowthWarning && (
        <div className="flex items-center gap-2 border-t border-soft bg-amber-500/[0.07] px-4 py-2 pl-14 text-[12.5px] text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>心跳正常但时长未涨，请检查直播间是否开播或是否触发风控</span>
        </div>
      )}
      {developerMode && (
        <div className="surface-subtle flex flex-wrap items-center gap-x-4 border-t border-soft px-4 py-1.5 pl-14 font-mono text-[11.5px] tabular-nums text-muted">
          <span>STAGGER {staggerMs}ms</span>
          <span>RTT {rt.avgLatencyMs}ms</span>
          <span>
            HB {rt.totalHeartbeatsOk}/{rt.totalHeartbeatsErr}
          </span>
          <span>
            ERR {hbTotal > 0 ? ((rt.totalHeartbeatsErr / hbTotal) * 100).toFixed(1) : "0.0"}%
          </span>
        </div>
      )}
    </div>
  );
});
