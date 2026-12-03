import React from "react";
import {
  AlertTriangle,
  Home,
  Moon,
  Play,
  Plus,
  ScrollText,
  Settings,
  Square,
  Sun,
  User,
} from "lucide-react";
import { api } from "../api";
import type { AccountRuntimeSnapshot, AccountSummary } from "../types";
import { computeTaskStats, getRuntimeOrIdle } from "../utils/format";
import { BrandLogo } from "./BrandLogo";
import { ProgressRing } from "./ProgressVisuals";
import { Tooltip } from "./Tooltip";

export const GITHUB_URL = "https://github.com/Sierror0908/BiliDropsHelper";

export type ActiveTab =
  | { kind: "overview" }
  | { kind: "account"; accountId: string }
  | { kind: "logs" }
  | { kind: "settings" };

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  accounts: AccountSummary[];
  runtimes: Record<string, AccountRuntimeSnapshot>;
  errorLogCount: number;
  hasUpdate: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenAddAccount: () => void;
  onToggleAccountRun: (accountId: string, isRunning: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  accounts,
  runtimes,
  errorLogCount,
  hasUpdate,
  theme,
  onToggleTheme,
  onOpenAddAccount,
  onToggleAccountRun,
}) => {
  const runningCount = Object.values(runtimes).filter(
    (r) => r.status === "running" || r.status === "starting"
  ).length;

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-soft bg-[var(--bg-sidebar)] select-none transition-colors">
      {/* Brand Header (clicks to GitHub) + Theme Toggle */}
      <div className="flex items-center justify-between gap-2 border-b border-soft px-4 py-4">
        <Tooltip label="访问 GitHub 仓库" placement="bottom">
          <button
            type="button"
            onClick={() => api.openExternalUrl(GITHUB_URL).catch(() => {})}
            className="flex min-w-0 items-center gap-2.5 text-left transition hover:opacity-85 active:scale-[0.98] cursor-pointer"
          >
            <BrandLogo size={36} />
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-bold tracking-tight text-ink">
                BiliDropsHelper
              </h1>
              <p className="text-xs text-muted">B 站直播掉宝助手</p>
            </div>
          </button>
        </Tooltip>

        <Tooltip
          label={theme === "dark" ? "切换浅色主题" : "切换深色主题"}
          placement="bottom"
        >
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-soft surface-subtle text-sub transition hover:border-pink-400/50 hover:text-pink-500 active:scale-95 cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-slate-600" />
            )}
          </button>
        </Tooltip>
      </div>

      {/* Primary Nav */}
      <nav className="space-y-1.5 px-3 py-3.5">
        <NavButton
          active={activeTab.kind === "overview"}
          icon={<Home className="h-[18px] w-[18px]" />}
          label="挂机主页"
          badge={runningCount > 0 ? `${runningCount} 运行` : undefined}
          badgeClass="bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
          onClick={() => onSelectTab({ kind: "overview" })}
        />
        <NavButton
          active={activeTab.kind === "logs"}
          icon={<ScrollText className="h-[18px] w-[18px]" />}
          label="运行日志"
          badge={errorLogCount > 0 ? String(errorLogCount) : undefined}
          badgeClass="bg-rose-500/15 text-rose-600 dark:text-rose-300"
          onClick={() => onSelectTab({ kind: "logs" })}
        />
        <NavButton
          active={activeTab.kind === "settings"}
          icon={<Settings className="h-[18px] w-[18px]" />}
          label="通知与设置"
          badge={hasUpdate ? "新版本" : undefined}
          badgeClass="bg-pink-500/15 text-pink-600 dark:text-pink-300"
          onClick={() => onSelectTab({ kind: "settings" })}
        />
      </nav>

      {/* Accounts Header */}
      <div className="flex items-center justify-between px-4 pb-2 pt-2">
        <span className="text-xs font-semibold text-muted">
          我的账号 ({accounts.length})
        </span>
        <button
          type="button"
          onClick={onOpenAddAccount}
          className="inline-flex items-center gap-1 rounded-lg bg-pink-500/12 px-2.5 py-1 text-xs font-semibold text-pink-600 transition hover:bg-pink-500/20 active:scale-95 dark:text-pink-300 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          添加账号
        </button>
      </div>

      {/* Account List */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 pb-4">
        {accounts.length === 0 ? (
          <button
            type="button"
            onClick={onOpenAddAccount}
            className="flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-7 text-center transition hover:border-pink-400 hover:bg-pink-50/40 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-900/40 dark:hover:border-pink-500/50 cursor-pointer"
          >
            <Plus className="mb-2 h-6 w-6 text-pink-500" />
            <span className="text-sm font-semibold text-ink">添加 B 站账号</span>
            <span className="mt-1 text-xs text-muted">
              扫码登录 / Cookie / 旧配置
            </span>
          </button>
        ) : (
          accounts.map((acc) => {
            const rt = getRuntimeOrIdle(runtimes, acc.id);
            const isSelected =
              activeTab.kind === "account" && activeTab.accountId === acc.id;
            const isRunning = rt.status === "running" || rt.status === "starting";
            const stats = computeTaskStats(rt.tasks);
            const isExpired = acc.authStatus === "expired";

            return (
              <div
                key={acc.id}
                onClick={() => onSelectTab({ kind: "account", accountId: acc.id })}
                className={`group relative flex items-center gap-3 rounded-2xl border p-2.5 transition cursor-pointer ${
                  isSelected
                    ? "border-pink-400/70 bg-pink-50/80 shadow-xs dark:border-pink-500/50 dark:bg-pink-500/12"
                    : "border-transparent bg-slate-50/80 hover:border-slate-200 hover:bg-slate-100/80 dark:bg-slate-800/40 dark:hover:border-slate-700 dark:hover:bg-slate-800/80"
                }`}
              >
                <div className="relative shrink-0">
                  {acc.profile?.avatarDataUrl ? (
                    <img
                      src={acc.profile.avatarDataUrl}
                      alt={acc.label}
                      className="h-10 w-10 rounded-full object-cover ring-2 ring-white dark:ring-slate-800"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                      <User className="h-5 w-5" />
                    </div>
                  )}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                      isExpired
                        ? "bg-rose-500"
                        : isRunning
                        ? "bg-emerald-500 animate-pulse"
                        : "bg-slate-400 dark:bg-slate-600"
                    }`}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-ink">
                      {acc.label}
                    </span>
                    {isExpired && (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted tabular-nums">
                    {isRunning ? (
                      <>
                        <span className="font-medium text-emerald-600 dark:text-emerald-400">
                          {rt.activeSessions}/{rt.targetSessions}
                        </span>
                        {rt.avgSpeedMultiplier > 0 && (
                          <span className="font-medium text-sky-600 dark:text-sky-400">
                            {rt.avgSpeedMultiplier.toFixed(1)}x
                          </span>
                        )}
                      </>
                    ) : isExpired ? (
                      <span className="font-medium text-rose-500">已失效</span>
                    ) : (
                      <span>{acc.profile ? `UID ${acc.profile.uid}` : "待验证"}</span>
                    )}
                  </div>
                </div>

                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                  <div className="transition-opacity group-hover:opacity-0">
                    {stats.totalMilestones > 0 ? (
                      <ProgressRing
                        percent={stats.overallPercent}
                        size={36}
                        strokeWidth={3.5}
                      />
                    ) : (
                      <span className="text-xs text-muted">--</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleAccountRun(acc.id, isRunning);
                    }}
                    className={`absolute inset-0 flex items-center justify-center rounded-xl opacity-0 transition group-hover:opacity-100 active:scale-90 cursor-pointer ${
                      isRunning
                        ? "bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 dark:text-rose-300"
                        : "bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25 dark:text-emerald-300"
                    }`}
                  >
                    {isRunning ? (
                      <Square className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};

const NavButton: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: string;
  badgeClass?: string;
  onClick: () => void;
}> = ({ active, icon, label, badge, badgeClass, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition active:scale-[0.99] cursor-pointer ${
      active
        ? "bg-pink-500/12 text-pink-600 dark:bg-pink-500/18 dark:text-pink-300"
        : "text-sub hover:bg-slate-100 dark:hover:bg-slate-800/70"
    }`}
  >
    <span className="flex items-center gap-3">
      <span className={active ? "text-pink-500 dark:text-pink-400" : "text-muted"}>
        {icon}
      </span>
      {label}
    </span>
    {badge && (
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${badgeClass}`}
      >
        {badge}
      </span>
    )}
  </button>
);
