import React, { useMemo } from "react";
import {
  CheckCircle2,
  Compass,
  Cpu,
  Gift,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Tv,
  Users,
} from "lucide-react";
import type { AccountActions } from "../../App";
import { useAllRuntimes } from "../../store/appStore";
import type { AccountSummary, GlobalConfig } from "../../types";
import { computeTaskStats, getRuntimeOrIdle, isRuntimeActive } from "../../utils/format";
import { IconButton } from "../ui";
import { AccountRow, OVERVIEW_GRID_COLS } from "./AccountRow";

interface OverviewDashboardProps {
  booted: boolean;
  config: GlobalConfig;
  accounts: AccountSummary[];
  busy: ReadonlySet<string>;
  actions: AccountActions;
  onStartAll: () => void;
  onStopAll: () => void;
  onRefreshAll: () => void;
  onClaimAll: () => void;
  onOpenAddAccount: () => void;
  onOpenDiscoverGlobal: () => void;
  onOpenParams: () => void;
  onStartTour: () => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  booted,
  config,
  accounts,
  busy,
  actions,
  onStartAll,
  onStopAll,
  onRefreshAll,
  onClaimAll,
  onOpenAddAccount,
  onOpenDiscoverGlobal,
  onOpenParams,
  onStartTour,
}) => {
  const runtimes = useAllRuntimes();

  const summary = useMemo(() => {
    let runningAccounts = 0;
    let activeSessions = 0;
    let speedSum = 0;
    let speedCount = 0;
    let claimable = 0;

    for (const a of accounts) {
      const rt = getRuntimeOrIdle(runtimes, a.id);
      if (isRuntimeActive(rt)) runningAccounts += 1;
      activeSessions += rt.activeSessions;
      if (rt.avgSpeedMultiplier > 0) {
        speedSum += rt.avgSpeedMultiplier;
        speedCount += 1;
      }
      const s = computeTaskStats(rt.tasks);
      claimable += s.claimableMilestones;
    }

    return {
      runningAccounts,
      activeSessions,
      avgSpeed: speedCount > 0 ? speedSum / speedCount : 0,
      claimable,
    };
  }, [accounts, runtimes]);

  const anyRunning = summary.runningAccounts > 0;
  const startingAll = busy.has("all:start");
  const stoppingAll = busy.has("all:stop");
  const refreshingAll = busy.has("all:refresh");
  const claimingAll = busy.has("all:claim");
  const sharedRooms = config.sharedRoomIds.join(", ");
  const sharedRoomPrimary =
    config.sharedRoomIds.length === 0
      ? "未配置"
      : config.sharedRoomIds.length === 1
      ? String(config.sharedRoomIds[0])
      : `${config.sharedRoomIds[0]} +${config.sharedRoomIds.length - 1}`;

  return (
    <div className="flex min-h-full flex-col">
      {/* Elevated 56px Page Header */}
      <header className="surface-header sticky top-0 z-10 flex h-14 items-center justify-between gap-4 px-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-[16px] font-semibold tracking-tight text-ink">工作台</h1>
          {accounts.length > 0 && (
            <span className="hidden items-center gap-1.5 rounded-full border border-soft bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[12px] tabular-nums text-sub sm:inline-flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  anyRunning ? "bg-emerald-500" : "bg-zinc-400"
                }`}
              />
              {anyRunning
                ? `${summary.runningAccounts}/${accounts.length} 运行 · ${summary.activeSessions} 会话${
                    summary.avgSpeed > 0 ? ` · ${summary.avgSpeed.toFixed(1)}x` : ""
                  }`
                : `${accounts.length} 个账号就绪`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2" data-tour="overview-actions">
          <IconButton
            bordered
            label={refreshingAll ? "刷新中…" : "刷新全部进度"}
            tooltipPlacement="bottom"
            disabled={refreshingAll || accounts.length === 0}
            onClick={onRefreshAll}
            icon={<RefreshCw className={`h-4 w-4 ${refreshingAll ? "animate-spin" : ""}`} />}
          />

          {(summary.claimable > 0 || claimingAll) && (
            <button
              type="button"
              disabled={claimingAll}
              onClick={onClaimAll}
              className="btn btn-reward"
            >
              {claimingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gift className="h-4 w-4" />
              )}
              {claimingAll ? "领取中" : `领取全部 (${summary.claimable})`}
            </button>
          )}

          {anyRunning || stoppingAll ? (
            <button
              key="stop-all"
              type="button"
              disabled={stoppingAll}
              onClick={onStopAll}
              className="btn btn-soft-danger"
            >
              {stoppingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3 w-3 fill-current" />
              )}
              {stoppingAll ? "停止中" : "全部停止"}
            </button>
          ) : (
            <button
              key="start-all"
              type="button"
              disabled={startingAll || accounts.length === 0}
              onClick={onStartAll}
              className="btn btn-brand"
            >
              {startingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3 w-3 fill-current" />
              )}
              {startingAll ? "启动中" : "全部开始"}
            </button>
          )}
        </div>
      </header>

      {/* Container-query aware Workbench Canvas */}
      <div className="@container mx-auto w-full max-w-[1060px] flex-1 space-y-5 px-6 py-5">
        {/* Zone 1: Global Target Configuration Card */}
        <section
          aria-label="全局挂机配置"
          data-tour="target-bar"
          className="card overflow-hidden"
        >
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 border-b border-soft px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#fb7299]" />
              <h2 className="text-[13px] font-semibold text-ink">全局挂机配置</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenDiscoverGlobal}
                data-tour="discover-tasks"
                className="btn btn-soft-pink btn-sm"
              >
                <Sparkles className="h-3.5 w-3.5" />
                发现任务
              </button>
              <button
                type="button"
                onClick={onOpenParams}
                className="btn btn-secondary btn-sm"
              >
                <Sliders className="h-3.5 w-3.5" />
                编辑参数
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenParams}
            data-tour="params-trigger"
            className="grid w-full cursor-pointer grid-cols-2 divide-x divide-y divide-[var(--border-soft)] text-left transition-colors hover:bg-[var(--bg-hover)]/45 @[620px]:grid-cols-4 @[620px]:divide-y-0"
          >
            <div className="px-4 py-3.5">
              <div className="param-key flex items-center gap-1.5">
                <Tv className="h-3.5 w-3.5 text-[#fb7299]" />
                直播间
              </div>
              <div
                className={`mt-1.5 truncate text-[15px] font-semibold ${
                  config.sharedRoomIds.length === 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "param-val"
                }`}
                title={sharedRooms || undefined}
              >
                {sharedRoomPrimary}
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="param-key flex items-center gap-1.5">
                <Gift className="h-3.5 w-3.5 text-amber-500" />
                掉宝任务
              </div>
              <div
                className={`mt-1.5 text-[15px] font-semibold ${
                  config.sharedTaskIds.length === 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-ink"
                }`}
              >
                {config.sharedTaskIds.length > 0 ? (
                  <>
                    <span className="param-val">{config.sharedTaskIds.length}</span>
                    <span className="ml-1 font-sans text-[12.5px] font-normal text-muted">项</span>
                  </>
                ) : (
                  "未配置"
                )}
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="param-key flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-sky-500" />
                并发 / 刷新
              </div>
              <div className="param-val mt-1.5 text-[15px] font-semibold">
                {config.defaultThreadCount}
                <span className="mx-1.5 font-normal text-muted">/</span>
                {config.taskQueryIntervalSeconds}s
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="param-key flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                自动领奖
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-[14.5px] font-semibold text-ink">
                <span
                  className={`h-2 w-2 rounded-full ${
                    config.autoClaimRewards ? "bg-emerald-500" : "bg-zinc-400"
                  }`}
                />
                {config.autoClaimRewards ? "已开启" : "手动领取"}
              </div>
            </div>
          </button>
        </section>

        {/* Zone 2: Account Execution Table */}
        <section aria-label="账号列表">
          {!booted ? (
            <div className="card divide-y divide-[var(--border-soft)] overflow-hidden">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3.5 px-4 py-4">
                  <div className="h-9 w-9 animate-pulse rounded-full bg-track" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-32 animate-pulse rounded bg-track" />
                    <div className="h-2.5 w-52 animate-pulse rounded bg-track" />
                  </div>
                </div>
              ))}
            </div>
          ) : accounts.length === 0 ? (
            <div className="card flex flex-col items-center justify-center px-6 py-20 text-center">
              <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl border border-soft bg-[var(--bg-subtle)] text-muted">
                <Users className="h-5 w-5" />
              </div>
              <p className="text-[15px] font-semibold text-ink">尚未添加 B 站账号</p>
              <p className="mt-1 text-[13px] text-muted">
                支持扫码登录、Cookie 导入或旧版 config.json 迁移
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                <button type="button" onClick={onOpenAddAccount} className="btn btn-brand">
                  <Plus className="h-4 w-4" />
                  添加账号
                </button>
                <button type="button" onClick={onStartTour} className="btn btn-secondary">
                  <Compass className="h-4 w-4" />
                  快速引导
                </button>
              </div>
            </div>
          ) : (
            <div className="card @container overflow-hidden" data-tour="account-list">
              {/* Distinct tinted table header band */}
              <div
                className={`table-head hidden items-center gap-3 px-4 py-2.5 ${OVERVIEW_GRID_COLS}`}
              >
                <span>账号</span>
                <span>状态</span>
                <span>直播间</span>
                <span>掉宝进度</span>
                <span className="text-right">速率 / 剩余</span>
                <span className="text-right">操作</span>
              </div>

              <div className="divide-y divide-[var(--border-soft)]">
                {accounts.map((acc) => (
                  <AccountRow
                    key={acc.id}
                    account={acc}
                    effectiveRoomIds={
                      acc.useGlobalConfig ? config.sharedRoomIds : acc.roomIds
                    }
                    developerMode={Boolean(config.developerMode)}
                    staggerMs={config.staggerMs}
                    isRefreshing={refreshingAll || busy.has(`refresh:${acc.id}`)}
                    isClaiming={claimingAll || busy.has(`claim:${acc.id}`)}
                    isToggling={stoppingAll || busy.has(`toggle:${acc.id}`)}
                    actions={actions}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
