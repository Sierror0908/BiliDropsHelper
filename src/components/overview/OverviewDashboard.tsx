import React, { useMemo } from "react";
import { Gift, Loader2, Play, Plus, RefreshCw, Square, Users } from "lucide-react";
import type { AccountActions } from "../../App";
import type { AccountRuntimeSnapshot, AccountSummary, GlobalConfig } from "../../types";
import {
  computeTaskStats,
  formatDurationZh,
  getRuntimeOrIdle,
  isRuntimeActive,
} from "../../utils/format";
import type { NotifyFn } from "../Toaster";
import { IconButton, PageHeader } from "../ui";
import { AccountCard } from "./AccountCard";
import { ParamsPanel } from "./ParamsPanel";
import { StatsStrip, type OverviewTotals } from "./StatsStrip";

interface OverviewDashboardProps {
  booted: boolean;
  config: GlobalConfig;
  configRef: React.MutableRefObject<GlobalConfig>;
  accounts: AccountSummary[];
  runtimes: Record<string, AccountRuntimeSnapshot>;
  busy: ReadonlySet<string>;
  actions: AccountActions;
  onConfigSaved: (config: GlobalConfig) => void;
  onStartAll: () => void;
  onStopAll: () => void;
  onRefreshAll: () => void;
  onClaimAll: () => void;
  onOpenAddAccount: () => void;
  onOpenDiscoverGlobal: () => void;
  onNotify: NotifyFn;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  booted,
  config,
  configRef,
  accounts,
  runtimes,
  busy,
  actions,
  onConfigSaved,
  onStartAll,
  onStopAll,
  onRefreshAll,
  onClaimAll,
  onOpenAddAccount,
  onOpenDiscoverGlobal,
  onNotify,
}) => {
  const totals = useMemo<OverviewTotals>(() => {
    const t: OverviewTotals = {
      accountCount: accounts.length,
      runningAccounts: 0,
      activeSessions: 0,
      targetSessions: 0,
      watchSecs: 0,
      avgSpeed: 0,
      milestonesTotal: 0,
      milestonesCompleted: 0,
      milestonesClaimed: 0,
      milestonesClaimable: 0,
    };
    let speedSum = 0;
    let speedCount = 0;
    for (const a of accounts) {
      const rt = getRuntimeOrIdle(runtimes, a.id);
      if (isRuntimeActive(rt)) t.runningAccounts += 1;
      t.activeSessions += rt.activeSessions;
      t.targetSessions += rt.targetSessions;
      t.watchSecs += rt.totalWatchGainedSecs;
      if (rt.avgSpeedMultiplier > 0) {
        speedSum += rt.avgSpeedMultiplier;
        speedCount += 1;
      }
      const s = computeTaskStats(rt.tasks);
      t.milestonesTotal += s.totalMilestones;
      t.milestonesCompleted += s.completedMilestones;
      t.milestonesClaimed += s.claimedMilestones;
      t.milestonesClaimable += s.claimableMilestones;
    }
    t.avgSpeed = speedCount > 0 ? speedSum / speedCount : 0;
    return t;
  }, [accounts, runtimes]);

  const anyRunning = totals.runningAccounts > 0;
  const togglingAll = busy.has("all:toggle");
  const refreshingAll = busy.has("all:refresh");
  const claimingAll = busy.has("all:claim");
  const sharedRooms = config.sharedRoomIds.join(", ");

  const subtitle = !booted
    ? "正在加载..."
    : accounts.length === 0
    ? "添加账号后即可开始挂机"
    : anyRunning
    ? `${totals.runningAccounts} / ${accounts.length} 个账号挂机中`
    : `${accounts.length} 个账号，均未运行`;

  return (
    <div className="space-y-4">
      <PageHeader
        title="挂机主页"
        subtitle={subtitle}
        actions={
          <>
            <IconButton
              label={refreshingAll ? "正在刷新全部进度..." : "刷新全部账号进度"}
              tooltipPlacement="bottom"
              disabled={refreshingAll || accounts.length === 0}
              onClick={onRefreshAll}
              icon={<RefreshCw className={`h-4 w-4 ${refreshingAll ? "animate-spin text-sky-500" : ""}`} />}
            />
            {totals.milestonesClaimable > 0 || claimingAll ? (
              <button
                type="button"
                disabled={claimingAll}
                onClick={onClaimAll}
                className="btn btn-reward"
              >
                {claimingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}
                {claimingAll ? "领取中..." : `一键领取 ${totals.milestonesClaimable}`}
              </button>
            ) : (
              <IconButton
                label="全账号检查并领奖"
                tooltipPlacement="bottom"
                disabled={accounts.length === 0}
                onClick={onClaimAll}
                icon={<Gift className="h-4 w-4" />}
              />
            )}
            {anyRunning ? (
              <button
                type="button"
                disabled={togglingAll}
                onClick={onStopAll}
                className="btn btn-danger"
              >
                {togglingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4 fill-current" />}
                {togglingAll ? "停止中..." : "全部停止"}
              </button>
            ) : (
              <button
                type="button"
                disabled={togglingAll || accounts.length === 0}
                onClick={onStartAll}
                className="btn btn-primary"
              >
                {togglingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                {togglingAll ? "启动中..." : "全部开始挂机"}
              </button>
            )}
          </>
        }
      />

      <StatsStrip totals={totals} formatDuration={formatDurationZh} />

      {booted ? (
        <ParamsPanel
          config={config}
          configRef={configRef}
          onConfigSaved={onConfigSaved}
          onOpenDiscover={onOpenDiscoverGlobal}
          onNotify={onNotify}
        />
      ) : (
        <div className="card h-14 animate-pulse" />
      )}

      {!booted ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="card h-48 animate-pulse p-4">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-full bg-track" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 rounded bg-track" />
                  <div className="h-3 w-1/2 rounded bg-track" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="card flex flex-col items-center justify-center border-dashed px-6 py-14 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-500/10">
            <Users className="h-7 w-7 text-pink-500" />
          </div>
          <h3 className="text-lg font-bold text-ink">还没有添加 B 站账号</h3>
          <p className="mt-1.5 max-w-md text-sm text-muted">
            支持多账号同时挂机、扫码自动保存免重扫，也可以一键导入旧版 config.json。
          </p>
          <button type="button" onClick={onOpenAddAccount} className="btn btn-primary btn-lg mt-5">
            <Plus className="h-4 w-4" />
            添加首个账号
          </button>
        </div>
      ) : (
        <section aria-label="账号列表">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-sub">
              账号 <span className="text-muted">· {accounts.length}</span>
            </h3>
            <button type="button" onClick={onOpenAddAccount} className="btn btn-ghost btn-sm">
              <Plus className="h-3.5 w-3.5" />
              添加账号
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 min-[1800px]:grid-cols-3">
            {accounts.map((acc) => (
              <AccountCard
                key={acc.id}
                account={acc}
                runtime={getRuntimeOrIdle(runtimes, acc.id)}
                roomsLabel={acc.useGlobalConfig ? sharedRooms : acc.roomIds.join(", ")}
                developerMode={Boolean(config.developerMode)}
                staggerMs={config.staggerMs}
                isRefreshing={busy.has(`refresh:${acc.id}`)}
                isClaiming={busy.has(`claim:${acc.id}`)}
                isToggling={busy.has(`toggle:${acc.id}`)}
                actions={actions}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
