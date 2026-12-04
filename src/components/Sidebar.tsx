import React, { memo, useCallback, useEffect, useState } from "react";
import {
  Layers,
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
import { GITHUB_URL } from "../constants";
import { useAccountRuntime, useAllRuntimes, useErrorLogCount } from "../store/appStore";
import type { AccountSummary } from "../types";
import {
  computeTaskStats,
  getAccountStatus,
  getRuntimeOrIdle,
  isRuntimeActive,
} from "../utils/format";
import { BrandLogo } from "./BrandLogo";
import { Tooltip } from "./Tooltip";
import { Avatar, statusDotClass } from "./ui";

export { GITHUB_URL };

export type ActiveTab =
  | { kind: "overview" }
  | { kind: "account"; accountId: string }
  | { kind: "logs" }
  | { kind: "settings" };

const COLLAPSE_KEY = "bdh_sidebar_collapsed";
const NARROW_QUERY = "(max-width: 820px)";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  accounts: AccountSummary[];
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

const RunningCountHint: React.FC<{ accounts: AccountSummary[] }> = ({ accounts }) => {
  const runtimes = useAllRuntimes();
  if (accounts.length === 0) return null;
  const running = accounts.reduce(
    (n, a) => (isRuntimeActive(getRuntimeOrIdle(runtimes, a.id)) ? n + 1 : n),
    0
  );
  return (
    <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11.5px] tabular-nums text-muted">
      {running > 0 ? `${running}/${accounts.length}` : accounts.length}
    </span>
  );
};

/**
 * Flicker-free desktop sidebar:
 * - Every icon & avatar stays pinned on the exact same X-axis (center x = 34px in 68px rail)
 *   so collapsing/expanding never causes horizontal icon jumps or text wrapping flashes.
 * - Switches width atomically in 1 paint frame to prevent 10-frame ResizeObserver / @container
 *   reflow stutter in the main workbench pane.
 * - Footer keeps a constant single-row height with only Theme toggle and Collapse toggle.
 */
export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  accounts,
  hasUpdate,
  appVersion,
  theme,
  onToggleTheme,
  onOpenAddAccount,
  onToggleAccountRun,
}) => {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const errorLogCount = useErrorLogCount();

  const selectAccount = useCallback(
    (id: string) => onSelectTab({ kind: "account", accountId: id }),
    [onSelectTab]
  );

  return (
    <aside
      className={`flex h-full shrink-0 flex-col overflow-hidden border-r border-soft bg-[var(--bg-sidebar)] select-none ${
        collapsed ? "w-[68px]" : "w-[236px]"
      }`}
    >
      {/* Brand header — logo pinned at x = 21px (center 34px); version sits cleanly beside brand */}
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-soft pl-[21px] pr-3">
        <BrandLogo size={26} />
        {!collapsed && (
          <div className="flex min-w-0 flex-1 items-baseline gap-1.5 overflow-hidden">
            <span className="truncate text-[14px] font-semibold tracking-tight text-ink">
              BiliDropsHelper
            </span>
            {appVersion && (
              <span className="shrink-0 font-mono text-[11px] text-muted">v{appVersion}</span>
            )}
          </div>
        )}
      </div>

      {/* Primary nav — icons pinned at x = 26px (center 34px) */}
      <nav className="space-y-1 px-2.5 py-3" aria-label="主导航">
        <NavButton
          collapsed={collapsed}
          active={activeTab.kind === "overview"}
          icon={<Layers className="h-4 w-4" />}
          label="工作台"
          trailing={!collapsed ? <RunningCountHint accounts={accounts} /> : undefined}
          onClick={() => onSelectTab({ kind: "overview" })}
        />
        <NavButton
          collapsed={collapsed}
          active={activeTab.kind === "logs"}
          icon={<ScrollText className="h-4 w-4" />}
          label="日志"
          dot={errorLogCount > 0 ? "danger" : undefined}
          trailing={
            !collapsed && errorLogCount > 0 ? (
              <span className="rounded-md bg-rose-500/12 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                {errorLogCount}
              </span>
            ) : undefined
          }
          tourId="nav-logs"
          onClick={() => onSelectTab({ kind: "logs" })}
        />
        <NavButton
          collapsed={collapsed}
          active={activeTab.kind === "settings"}
          icon={<Settings className="h-4 w-4" />}
          label="设置"
          dot={hasUpdate ? "brand" : undefined}
          trailing={
            !collapsed && hasUpdate ? (
              <span className="rounded-md bg-[#fb7299]/14 px-1.5 py-0.5 text-[11.5px] font-semibold text-[#fb7299]">
                更新
              </span>
            ) : undefined
          }
          tourId="nav-settings"
          onClick={() => onSelectTab({ kind: "settings" })}
        />
      </nav>

      {/* Accounts section header — constant height in both states */}
      <div
        className={`mt-1 flex h-10 shrink-0 items-center border-t border-soft ${
          collapsed ? "justify-center px-2" : "justify-between pl-[21px] pr-2.5"
        }`}
      >
        {!collapsed && <span className="param-key whitespace-nowrap">账号列表</span>}
        <Tooltip label="添加账号" placement={collapsed ? "right" : "bottom"}>
          <button
            type="button"
            aria-label="添加账号"
            data-tour="add-account"
            onClick={onOpenAddAccount}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12.5px] font-medium text-sub transition hover:bg-[var(--bg-hover)] hover:text-ink cursor-pointer"
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="whitespace-nowrap">添加</span>}
          </button>
        </Tooltip>
      </div>

      {/* Account list — avatars pinned at x = 21px (center 34px) */}
      <div className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-2.5 pb-2">
        {accounts.length === 0 ? (
          !collapsed && (
            <button
              type="button"
              onClick={onOpenAddAccount}
              className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] px-3 py-3.5 text-[13px] text-muted transition hover:border-[#fb7299]/60 hover:text-ink cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              扫码添加账号
            </button>
          )
        ) : (
          accounts.map((acc) => (
            <SidebarAccountRow
              key={acc.id}
              account={acc}
              selected={activeTab.kind === "account" && activeTab.accountId === acc.id}
              collapsed={collapsed}
              onSelect={selectAccount}
              onToggleRun={onToggleAccountRun}
            />
          ))
        )}
      </div>

      {/* Minimal constant-height footer: strictly Theme toggle + Collapse toggle */}
      <div
        className={`flex h-12 shrink-0 items-center border-t border-soft ${
          collapsed ? "justify-center gap-1 px-1" : "justify-between px-3"
        }`}
      >
        <FooterButton
          placement={collapsed ? "right" : "top"}
          label={theme === "dark" ? "切换浅色模式" : "切换深色模式"}
          onClick={onToggleTheme}
          compact={collapsed}
          icon={theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        />
        <FooterButton
          placement={collapsed ? "right" : "top"}
          label={collapsed ? "展开侧栏" : "收起侧栏"}
          onClick={toggleCollapsed}
          compact={collapsed}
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
  compact?: boolean;
}> = ({ label, icon, onClick, placement, compact = false }) => (
  <Tooltip label={label} placement={placement}>
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`icon-btn ${compact ? "!h-7 !w-7" : "icon-btn-sm"}`}
    >
      {icon}
    </button>
  </Tooltip>
);

const SidebarAccountRow = memo(function SidebarAccountRow({
  account: acc,
  selected,
  collapsed,
  onSelect,
  onToggleRun,
}: {
  account: AccountSummary;
  selected: boolean;
  collapsed: boolean;
  onSelect: (id: string) => void;
  onToggleRun: (id: string, isRunning: boolean) => void;
}) {
  const rt = useAccountRuntime(acc.id);
  const status = getAccountStatus(acc.authStatus, rt);
  const isRunning = isRuntimeActive(rt);
  const stats = computeTaskStats(rt.tasks);
  const isExpired = status.key === "expired";

  // Left padding 11px inside px-2.5 (10px) = 21px -> 26px avatar centered at 34px in 68px rail
  const row = (
    <div
      className={`group relative flex h-10 items-center rounded-lg pl-[11px] pr-2 transition-colors ${
        selected
          ? "bg-[#fb7299]/11 text-ink dark:bg-[#fb7299]/15"
          : "text-sub hover:bg-[var(--bg-hover)] hover:text-ink"
      }`}
    >
      {selected && (
        <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-[#fb7299]" />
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
          size={26}
          status={collapsed ? status.key : undefined}
        />
        {!collapsed && (
          <span className="min-w-0 flex-1 truncate whitespace-nowrap text-[13.5px] font-medium">
            {acc.label}
          </span>
        )}
      </button>

      {!collapsed && (
        <div className="relative flex h-6 w-12 shrink-0 items-center justify-end">
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[12px] tabular-nums transition-opacity group-hover:opacity-0 group-focus-within:opacity-0 ${
              isExpired
                ? "text-rose-500"
                : isRunning
                ? "font-medium text-emerald-600 dark:text-emerald-400"
                : "text-muted"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass(status.key)}`} />
            {isExpired
              ? "失效"
              : isRunning && rt.avgSpeedMultiplier > 0
              ? `${rt.avgSpeedMultiplier.toFixed(1)}x`
              : isRunning
              ? "启动"
              : stats.totalMilestones > 0
              ? `${stats.overallPercent}%`
              : "—"}
          </span>
          <button
            type="button"
            disabled={isExpired && !isRunning}
            aria-label={isRunning ? `停止 ${acc.label}` : `启动 ${acc.label}`}
            onClick={() => onToggleRun(acc.id, isRunning)}
            className={`absolute right-0 flex h-6 w-6 items-center justify-center rounded-md opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 disabled:hidden cursor-pointer ${
              isRunning
                ? "text-rose-500 hover:bg-rose-500/15"
                : "text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
            }`}
          >
            {isRunning ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
          </button>
        </div>
      )}
    </div>
  );

  return collapsed ? (
    <Tooltip block label={`${acc.label} · ${status.label}`} placement="right">
      {row}
    </Tooltip>
  ) : (
    row
  );
});

const NavButton: React.FC<{
  collapsed: boolean;
  active: boolean;
  icon: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
  dot?: "danger" | "brand";
  tourId?: string;
  onClick: () => void;
}> = ({ collapsed, active, icon, label, trailing, dot, tourId, onClick }) => {
  const dotClass = dot === "danger" ? "bg-rose-500" : "bg-[#fb7299]";

  // Left padding 16px inside px-2.5 (10px) = 26px -> 16px icon centered at 34px in 68px rail
  const btn = (
    <button
      type="button"
      data-tour={tourId}
      onClick={onClick}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={`relative flex h-9 w-full items-center rounded-lg pl-4 pr-2.5 text-[13.5px] font-medium transition-colors cursor-pointer ${
        active
          ? "bg-[#fb7299]/11 text-ink dark:bg-[#fb7299]/15"
          : "text-sub hover:bg-[var(--bg-hover)] hover:text-ink"
      }`}
    >
      {active && (
        <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-[#fb7299]" />
      )}
      <span className={`shrink-0 ${active ? "text-[#fb7299]" : "text-muted"}`}>{icon}</span>
      {!collapsed && (
        <>
          <span className="ml-2.5 flex-1 truncate whitespace-nowrap text-left">{label}</span>
          {trailing}
        </>
      )}
      {collapsed && dot && (
        <span className={`absolute right-2.5 top-2 h-1.5 w-1.5 rounded-full ${dotClass}`} />
      )}
    </button>
  );

  return collapsed ? (
    <Tooltip block label={label} placement="right">
      {btn}
    </Tooltip>
  ) : (
    btn
  );
};
