import React, { memo, useCallback, useEffect, useState } from "react";
import {
  Github,
  Home,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  ScrollText,
  Settings,
  Square,
  Sun,
} from "lucide-react";
import { api } from "../api";
import type { AccountRuntimeSnapshot, AccountSummary } from "../types";
import {
  computeTaskStats,
  getAccountStatus,
  getRuntimeOrIdle,
  isRuntimeActive,
} from "../utils/format";
import { BrandLogo } from "./BrandLogo";
import { Tooltip } from "./Tooltip";
import { Avatar } from "./ui";

export const GITHUB_URL = "https://github.com/Sierror0908/BiliDropsHelper";

export type ActiveTab =
  | { kind: "overview" }
  | { kind: "account"; accountId: string }
  | { kind: "logs" }
  | { kind: "settings" };

const COLLAPSE_KEY = "bdh_sidebar_collapsed";
const NARROW_QUERY = "(max-width: 1023px)";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  accounts: AccountSummary[];
  runtimes: Record<string, AccountRuntimeSnapshot>;
  errorLogCount: number;
  hasUpdate: boolean;
  appVersion: string;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenAddAccount: () => void;
  onToggleAccountRun: (accountId: string, isRunning: boolean) => void;
}

function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(COLLAPSE_KEY);
      if (saved !== null) return saved === "1";
    } catch {
      // ignore
    }
    return window.matchMedia(NARROW_QUERY).matches;
  });

  // Auto-collapse to an icon rail when the window gets narrow, re-expand when wide.
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = (e: MediaQueryListEvent) => setCollapsed(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {
        // ignore
      }
      return !c;
    });
  }, []);

  return [collapsed, toggle];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  accounts,
  runtimes,
  errorLogCount,
  hasUpdate,
  appVersion,
  theme,
  onToggleTheme,
  onOpenAddAccount,
  onToggleAccountRun,
}) => {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();

  const runningCount = accounts.reduce(
    (n, a) => (isRuntimeActive(getRuntimeOrIdle(runtimes, a.id)) ? n + 1 : n),
    0
  );

  const selectAccount = useCallback(
    (id: string) => onSelectTab({ kind: "account", accountId: id }),
    [onSelectTab]
  );

  return (
    <aside
      className={`flex h-full shrink-0 flex-col border-r border-soft bg-[var(--bg-sidebar)] select-none transition-[width] duration-200 ${
        collapsed ? "w-[68px]" : "w-64"
      }`}
    >
      {/* Brand */}
      <div className={`flex items-center gap-2.5 px-3.5 pb-3 pt-4 ${collapsed ? "justify-center" : ""}`}>
        <BrandLogo size={collapsed ? 34 : 36} />
        {!collapsed && (
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-bold leading-tight tracking-tight text-ink">
              BiliDropsHelper
            </h1>
            <p className="text-xs text-muted">B 站直播掉宝助手</p>
          </div>
        )}
      </div>

      {/* Primary nav */}
      <nav className="space-y-0.5 px-2.5 py-2" aria-label="主导航">
        <NavButton
          collapsed={collapsed}
          active={activeTab.kind === "overview"}
          icon={<Home className="h-[18px] w-[18px]" />}
          label="挂机主页"
          badge={runningCount > 0 ? `${runningCount} 运行` : undefined}
          badgeTone="success"
          onClick={() => onSelectTab({ kind: "overview" })}
        />
        <NavButton
          collapsed={collapsed}
          active={activeTab.kind === "logs"}
          icon={<ScrollText className="h-[18px] w-[18px]" />}
          label="运行日志"
          badge={errorLogCount > 0 ? String(errorLogCount) : undefined}
          badgeTone="danger"
          onClick={() => onSelectTab({ kind: "logs" })}
        />
        <NavButton
          collapsed={collapsed}
          active={activeTab.kind === "settings"}
          icon={<Settings className="h-[18px] w-[18px]" />}
          label="通知与设置"
          badge={hasUpdate ? "新版本" : undefined}
          badgeTone="brand"
          onClick={() => onSelectTab({ kind: "settings" })}
        />
      </nav>

      {/* Accounts header */}
      <div
        className={`mt-2 flex items-center px-4 pb-1.5 ${
          collapsed ? "justify-center px-2" : "justify-between"
        }`}
      >
        {!collapsed && (
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">
            账号 · {accounts.length}
          </span>
        )}
        <Tooltip label="添加账号" placement={collapsed ? "right" : "bottom"}>
          <button
            type="button"
            aria-label="添加账号"
            onClick={onOpenAddAccount}
            className="btn btn-soft-pink btn-sm !h-7 !px-2"
          >
            <Plus className="h-3.5 w-3.5" />
            {!collapsed && "添加"}
          </button>
        </Tooltip>
      </div>

      {/* Account list */}
      <div className="flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-2.5 pb-3">
        {accounts.length === 0
          ? !collapsed && (
              <button
                type="button"
                onClick={onOpenAddAccount}
                className="mt-1 flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-6 text-center transition hover:border-pink-400 hover:bg-pink-500/5 cursor-pointer"
              >
                <Plus className="mb-1.5 h-5 w-5 text-pink-500" />
                <span className="text-sm font-semibold text-ink">添加 B 站账号</span>
                <span className="mt-0.5 text-xs text-muted">扫码 / Cookie / 旧配置</span>
              </button>
            )
          : accounts.map((acc) => (
              <SidebarAccountRow
                key={acc.id}
                account={acc}
                runtime={getRuntimeOrIdle(runtimes, acc.id)}
                selected={activeTab.kind === "account" && activeTab.accountId === acc.id}
                collapsed={collapsed}
                onSelect={selectAccount}
                onToggleRun={onToggleAccountRun}
              />
            ))}
      </div>

      {/* Footer */}
      <div
        className={`flex items-center gap-1 border-t border-soft px-2.5 py-2.5 ${
          collapsed ? "flex-col" : ""
        }`}
      >
        <FooterButton
          placement={collapsed ? "right" : "top"}
          label={theme === "dark" ? "切换浅色主题" : "切换深色主题"}
          onClick={onToggleTheme}
          icon={
            theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )
          }
        />
        <FooterButton
          placement={collapsed ? "right" : "top"}
          label="访问 GitHub 仓库"
          onClick={() => api.openExternalUrl(GITHUB_URL).catch(() => {})}
          icon={<Github className="h-4 w-4" />}
        />
        {!collapsed && appVersion && (
          <span className="ml-auto mr-1 font-mono text-[11px] text-muted">v{appVersion}</span>
        )}
        <FooterButton
          placement={collapsed ? "right" : "top"}
          label={collapsed ? "展开侧栏" : "收起侧栏"}
          onClick={toggleCollapsed}
          icon={
            collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )
          }
        />
      </div>
    </aside>
  );
};

const FooterButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  placement: "top" | "right";
}> = ({ label, icon, onClick, placement }) => (
  <Tooltip label={label} placement={placement}>
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="btn btn-ghost btn-sm !h-8 !w-8 !px-0"
    >
      {icon}
    </button>
  </Tooltip>
);

const SidebarAccountRow = memo(function SidebarAccountRow({
  account: acc,
  runtime: rt,
  selected,
  collapsed,
  onSelect,
  onToggleRun,
}: {
  account: AccountSummary;
  runtime: AccountRuntimeSnapshot;
  selected: boolean;
  collapsed: boolean;
  onSelect: (id: string) => void;
  onToggleRun: (id: string, isRunning: boolean) => void;
}) {
  const status = getAccountStatus(acc.authStatus, rt);
  const isRunning = isRuntimeActive(rt);
  const stats = computeTaskStats(rt.tasks);
  const isExpired = status.key === "expired";

  const secondary =
    isRunning && rt.targetSessions > 0
      ? `${rt.activeSessions}/${rt.targetSessions} 会话${
          rt.avgSpeedMultiplier > 0 ? ` · ${rt.avgSpeedMultiplier.toFixed(1)}x` : ""
        }`
      : status.label;

  const row = (
    <div
      className={`group relative flex items-center gap-2.5 rounded-xl p-2 transition ${
        selected
          ? "bg-pink-500/10 dark:bg-pink-500/15"
          : "hover:bg-[var(--bg-hover)]"
      } ${collapsed ? "justify-center" : ""}`}
    >
      {selected && (
        <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-[#fb7299]" />
      )}
      <button
        type="button"
        onClick={() => onSelect(acc.id)}
        aria-label={`${acc.label}（${status.label}）`}
        aria-current={selected ? "page" : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
      >
        <Avatar
          src={acc.profile?.avatarDataUrl}
          alt={acc.label}
          size={collapsed ? 36 : 34}
          status={status.key}
        />
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate text-sm font-semibold ${
                selected ? "text-pink-600 dark:text-pink-300" : "text-ink"
              }`}
            >
              {acc.label}
            </span>
            <span
              className={`block truncate text-xs tabular-nums ${
                isExpired
                  ? "text-rose-500"
                  : isRunning
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-muted"
              }`}
            >
              {secondary}
            </span>
          </span>
        )}
      </button>

      {!collapsed && (
        <div className="relative flex h-8 w-10 shrink-0 items-center justify-end">
          <span className="text-xs font-semibold tabular-nums text-muted transition-opacity group-hover:opacity-0 group-focus-within:opacity-0">
            {stats.totalMilestones > 0 ? `${stats.overallPercent}%` : "--"}
          </span>
          <button
            type="button"
            disabled={isExpired && !isRunning}
            aria-label={isRunning ? `停止 ${acc.label}` : `启动 ${acc.label}`}
            onClick={() => onToggleRun(acc.id, isRunning)}
            className={`absolute right-0 flex h-8 w-8 items-center justify-center rounded-lg opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 disabled:hidden cursor-pointer ${
              isRunning
                ? "btn-soft-danger"
                : "btn-soft-success"
            }`}
          >
            {isRunning ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
          </button>
        </div>
      )}
    </div>
  );

  return collapsed ? (
    <div className="w-full" title={`${acc.label} · ${status.label}`}>
      {row}
    </div>
  ) : (
    row
  );
});

const NavButton: React.FC<{
  collapsed: boolean;
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: string;
  badgeTone: "success" | "danger" | "brand";
  onClick: () => void;
}> = ({ collapsed, active, icon, label, badge, badgeTone, onClick }) => {
  const toneClass =
    badgeTone === "success"
      ? "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300"
      : badgeTone === "danger"
      ? "bg-rose-500/14 text-rose-600 dark:text-rose-300"
      : "bg-pink-500/14 text-pink-600 dark:text-pink-300";
  const dotClass =
    badgeTone === "success"
      ? "bg-emerald-500"
      : badgeTone === "danger"
      ? "bg-rose-500"
      : "bg-pink-500";

  const btn = (
    <button
      type="button"
      onClick={onClick}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={`relative flex w-full items-center rounded-xl text-sm font-semibold transition cursor-pointer ${
        collapsed ? "h-10 justify-center" : "justify-between px-3 py-2"
      } ${
        active
          ? "bg-pink-500/10 text-pink-600 dark:bg-pink-500/15 dark:text-pink-300"
          : "text-sub hover:bg-[var(--bg-hover)] hover:text-ink"
      }`}
    >
      <span className="flex items-center gap-3">
        <span className={active ? "text-pink-500 dark:text-pink-400" : "text-muted"}>{icon}</span>
        {!collapsed && label}
      </span>
      {badge &&
        (collapsed ? (
          <span className={`absolute right-2.5 top-2 h-2 w-2 rounded-full ${dotClass}`} />
        ) : (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${toneClass}`}>
            {badge}
          </span>
        ))}
    </button>
  );

  return collapsed ? (
    <Tooltip block label={badge ? `${label}（${badge}）` : label} placement="right">
      {btn}
    </Tooltip>
  ) : (
    btn
  );
};
