import React from "react";
import { Clock, Gift, Radio, Users } from "lucide-react";
import { ProgressBar } from "../ui";

export interface OverviewTotals {
  accountCount: number;
  runningAccounts: number;
  activeSessions: number;
  targetSessions: number;
  watchSecs: number;
  avgSpeed: number;
  milestonesTotal: number;
  milestonesCompleted: number;
  milestonesClaimed: number;
  milestonesClaimable: number;
}

export const StatsStrip: React.FC<{
  totals: OverviewTotals;
  formatDuration: (secs: number) => string;
}> = ({ totals: t, formatDuration }) => {
  const sessionPct = t.targetSessions > 0 ? (t.activeSessions / t.targetSessions) * 100 : 0;
  const dropPct = t.milestonesTotal > 0 ? (t.milestonesCompleted / t.milestonesTotal) * 100 : 0;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        icon={<Users className="h-4 w-4" />}
        iconClass="bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
        label="运行账号"
        value={
          <>
            {t.runningAccounts}
            <span className="text-base font-semibold text-muted"> / {t.accountCount}</span>
          </>
        }
        footer={
          <ProgressBar
            percent={t.accountCount > 0 ? (t.runningAccounts / t.accountCount) * 100 : 0}
            tone="success"
            height={4}
            label="运行账号比例"
          />
        }
      />
      <StatCard
        icon={<Radio className="h-4 w-4" />}
        iconClass="bg-sky-500/12 text-sky-600 dark:text-sky-400"
        label="活跃会话"
        value={
          <>
            {t.activeSessions}
            {t.targetSessions > 0 && (
              <span className="text-base font-semibold text-muted"> / {t.targetSessions}</span>
            )}
          </>
        }
        footer={<ProgressBar percent={sessionPct} tone="info" height={4} label="会话建立进度" />}
      />
      <StatCard
        icon={<Clock className="h-4 w-4" />}
        iconClass="bg-violet-500/12 text-violet-600 dark:text-violet-400"
        label="本次有效时长"
        value={formatDuration(t.watchSecs)}
        footer={
          <span className="text-xs text-muted">
            平均倍率{" "}
            <strong className="font-semibold tabular-nums text-ink">
              {t.avgSpeed > 0 ? `${t.avgSpeed.toFixed(1)}x` : "--"}
            </strong>
          </span>
        }
      />
      <StatCard
        icon={<Gift className="h-4 w-4" />}
        iconClass="bg-pink-500/12 text-pink-600 dark:text-pink-400"
        label="掉宝进度"
        value={
          t.milestonesTotal > 0 ? (
            <>
              {t.milestonesCompleted}
              <span className="text-base font-semibold text-muted"> / {t.milestonesTotal}</span>
            </>
          ) : (
            "--"
          )
        }
        accent={
          t.milestonesClaimable > 0 ? (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              {t.milestonesClaimable} 待领
            </span>
          ) : t.milestonesClaimed > 0 ? (
            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {t.milestonesClaimed} 已领
            </span>
          ) : undefined
        }
        footer={<ProgressBar percent={dropPct} height={4} label="掉宝达标进度" />}
      />
    </div>
  );
};

const StatCard: React.FC<{
  icon: React.ReactNode;
  iconClass: string;
  label: string;
  value: React.ReactNode;
  accent?: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ icon, iconClass, label, value, accent, footer }) => (
  <div className="card flex flex-col gap-2 px-4 py-3.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-muted">{label}</span>
      <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${iconClass}`}>
        {icon}
      </span>
    </div>
    <div className="flex flex-wrap items-baseline gap-2">
      <span className="text-2xl font-bold leading-none tracking-tight text-ink tabular-nums">
        {value}
      </span>
      {accent}
    </div>
    {footer && <div className="mt-auto pt-1">{footer}</div>}
  </div>
);
