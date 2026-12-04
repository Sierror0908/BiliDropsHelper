import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { AccountDetailView } from "./components/AccountDetailView";
import { AddAccountModal } from "./components/AddAccountModal";
import { LogsView } from "./components/LogsView";
import { OverviewDashboard } from "./components/overview/OverviewDashboard";
import { PowerCountdownBanner } from "./components/PowerCountdownBanner";
import { Sidebar, type ActiveTab } from "./components/Sidebar";
import { SettingsView } from "./components/SettingsView";
import { TaskDiscoveryModal } from "./components/TaskDiscoveryModal";
import { Toaster, useToasts } from "./components/Toaster";
import { UpdateBanner } from "./components/UpdateBanner";
import { UpdateModal } from "./components/UpdateModal";
import { useAppData } from "./hooks/useAppData";
import type {
  AccountSummary,
  GlobalConfig,
  MissionRewardClaimResult,
  UpdateCheckResult,
} from "./types";
import { getRuntimeOrIdle } from "./utils/format";

const IGNORED_UPDATE_KEY = "bdh_ignored_update_version";
const FALLBACK_ROOM_ID = 23612045;

export interface AccountActions {
  start: (accountId: string) => void;
  stop: (accountId: string) => void;
  refresh: (accountId: string) => void;
  claim: (accountId: string, taskIds?: string[]) => void;
  verify: (accountId: string) => void;
  reauth: (account: AccountSummary) => void;
  select: (accountId: string) => void;
}

function summarizeClaimToast(results: MissionRewardClaimResult[]): {
  message: string;
  kind: "info" | "error";
} {
  if (results.length === 0) {
    return { message: "暂无可领取的奖励", kind: "info" };
  }
  const newlyClaimed = results.filter((r) => r.success && !r.skipped).length;
  const alreadyClaimed = results.filter((r) => r.success && r.skipped).length;
  const failed = results.filter((r) => !r.success && !r.skipped).length;

  if (failed > 0) {
    return {
      message: `领奖完成：成功 ${newlyClaimed}，已领 ${alreadyClaimed}，失败 ${failed}（详见运行日志）`,
      kind: "error",
    };
  }
  if (newlyClaimed > 0) {
    return {
      message:
        alreadyClaimed > 0
          ? `成功领取 ${newlyClaimed} 个奖励（另有 ${alreadyClaimed} 个此前已领）`
          : `成功领取 ${newlyClaimed} 个奖励`,
      kind: "info",
    };
  }
  if (alreadyClaimed > 0) {
    return { message: `所选 ${alreadyClaimed} 个奖励均已领取`, kind: "info" };
  }
  return { message: "当前暂无满足条件的待领奖励", kind: "info" };
}

function readIgnoredVersion(): string | null {
  try {
    return localStorage.getItem(IGNORED_UPDATE_KEY);
  } catch {
    return null;
  }
}

/** Dev-only: `?theme=dark|light` overrides the saved theme (used for mock screenshots). */
function devThemeOverride(): "light" | "dark" | null {
  if (!import.meta.env.DEV) return null;
  const t = new URLSearchParams(window.location.search).get("theme");
  return t === "dark" || t === "light" ? t : null;
}

/** Dev-only: `?view=logs|settings|account:<id>` deep link (used for mock screenshots). */
function devInitialTab(): ActiveTab {
  if (!import.meta.env.DEV) return { kind: "overview" };
  const v = new URLSearchParams(window.location.search).get("view") ?? "";
  if (v === "logs" || v === "settings") return { kind: v };
  if (v.startsWith("account:")) return { kind: "account", accountId: v.slice(8) };
  return { kind: "overview" };
}

export default function App() {
  const { toasts, push: pushToast, dismiss: dismissToast } = useToasts();
  const data = useAppData((msg) => pushToast(msg, "error"));
  const { config, accounts, runtimes, logs, configRef, accountsRef, setConfig } = data;

  const [activeTab, setActiveTab] = useState<ActiveTab>(devInitialTab);

  // ---- Update check ----
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  // ---- Busy flags for every async action, keyed e.g. "refresh:<id>", "all:claim" ----
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [claimingIds, setClaimingIds] = useState<ReadonlySet<string>>(() => new Set());

  // ---- Modals ----
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [reauthTarget, setReauthTarget] = useState<AccountSummary | null>(null);
  const [discoverModal, setDiscoverModal] = useState<{
    open: boolean;
    targetAccountId: string | null;
    defaultRoomId: number;
    description: string;
  }>({
    open: false,
    targetAccountId: null,
    defaultRoomId: FALLBACK_ROOM_ID,
    description: "主页共享任务列表",
  });

  // ---- Theme ----
  const themeOverride = useMemo(devThemeOverride, []);
  const theme: "light" | "dark" =
    themeOverride ?? (config.theme === "dark" ? "dark" : "light");

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme !== "dark");
  }, [theme]);

  const handleToggleTheme = useCallback(async () => {
    const latest = configRef.current;
    const nextCfg = { ...latest, theme: latest.theme === "dark" ? "light" : "dark" };
    setConfig(nextCfg);
    try {
      setConfig(await api.updateGlobalConfig(nextCfg));
    } catch (err) {
      pushToast(`主题保存失败: ${err}`, "error");
    }
  }, [configRef, setConfig, pushToast]);

  // ---- Silent background update check on startup ----
  useEffect(() => {
    let cancelled = false;
    api
      .checkForUpdates()
      .then((res) => {
        if (cancelled || !res.hasUpdate) return;
        setUpdateInfo(res);
        if (readIgnoredVersion() === res.latestVersion) setUpdateBannerDismissed(true);
      })
      .catch(() => {
        // Stay silent on offline/network errors during startup
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- If the selected account disappears (removed from tray / elsewhere), go home ----
  const selectedAccount = useMemo(() => {
    if (activeTab.kind !== "account") return null;
    return accounts.find((a) => a.id === activeTab.accountId) ?? null;
  }, [activeTab, accounts]);

  useEffect(() => {
    if (data.booted && activeTab.kind === "account" && !selectedAccount) {
      setActiveTab({ kind: "overview" });
    }
  }, [data.booted, activeTab, selectedAccount]);

  const errorLogCount = useMemo(
    () => logs.reduce((n, l) => (l.level === "error" ? n + 1 : n), 0),
    [logs]
  );

  // ---- Async action plumbing (stable callbacks so memoized cards don't re-render) ----
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const runBusy = useCallback(
    async <T,>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
      if (busyRef.current.has(key)) return undefined;
      setBusy((s) => new Set(s).add(key));
      try {
        return await fn();
      } catch (err) {
        pushToast(String(err), "error");
        return undefined;
      } finally {
        setBusy((s) => {
          const next = new Set(s);
          next.delete(key);
          return next;
        });
      }
    },
    [pushToast]
  );

  const openReauth = useCallback((acc: AccountSummary | null) => {
    setReauthTarget(acc);
    setAddAccountOpen(true);
  }, []);

  const accountActions = useMemo<AccountActions>(
    () => ({
      start: (id) => void runBusy(`toggle:${id}`, () => api.startAccount(id)),
      stop: (id) => void runBusy(`toggle:${id}`, () => api.stopAccount(id)),
      refresh: (id) =>
        void runBusy(`refresh:${id}`, async () => {
          await api.refreshAccountTasks(id);
          pushToast("任务进度已刷新");
        }),
      verify: (id) =>
        void runBusy(`verify:${id}`, async () => {
          const a = await api.verifyAccount(id);
          const ok = a.authStatus === "valid";
          pushToast(ok ? "登录状态有效" : "登录已失效，请重新扫码", ok ? "info" : "error");
        }),
      claim: (id, taskIds) => {
        if (busyRef.current.has(`claim:${id}`)) return;
        const ids = taskIds ?? [];
        if (ids.length > 0) {
          setClaimingIds((prev) => {
            const next = new Set(prev);
            ids.forEach((t) => next.add(t));
            return next;
          });
        }
        void runBusy(`claim:${id}`, async () => {
          try {
            const results = await api.claimAccountRewards(id, taskIds ?? null);
            const s = summarizeClaimToast(results);
            pushToast(s.message, s.kind);
          } finally {
            if (ids.length > 0) {
              setClaimingIds((prev) => {
                const next = new Set(prev);
                ids.forEach((t) => next.delete(t));
                return next;
              });
            }
          }
        });
      },
      reauth: (acc) => openReauth(acc),
      select: (id) => setActiveTab({ kind: "account", accountId: id }),
    }),
    [runBusy, pushToast, openReauth]
  );

  const toggleAccountRun = useCallback(
    (id: string, isRunning: boolean) =>
      isRunning ? accountActions.stop(id) : accountActions.start(id),
    [accountActions]
  );

  const openAddAccount = useCallback(() => openReauth(null), [openReauth]);

  const handleStartAll = useCallback(
    () =>
      void runBusy("all:toggle", async () => {
        const res = await api.startAllAccounts();
        const errs = res.filter(([, e]) => e !== null);
        if (errs.length === 0) pushToast(`已启动全部 ${res.length} 个账号`);
        else
          pushToast(
            `${res.length - errs.length}/${res.length} 个账号已启动，失败：${errs[0][1]}`,
            "error"
          );
      }),
    [runBusy, pushToast]
  );

  const handleStopAll = useCallback(
    () =>
      void runBusy("all:toggle", async () => {
        await api.stopAllAccounts();
        pushToast("已停止全部账号");
      }),
    [runBusy, pushToast]
  );

  const handleRefreshAll = useCallback(
    () =>
      void runBusy("all:refresh", async () => {
        const count = await api.refreshAllTasks();
        pushToast(`已刷新 ${count} 个账号的任务进度`);
      }),
    [runBusy, pushToast]
  );

  const handleClaimAll = useCallback(
    () =>
      void runBusy("all:claim", async () => {
        const s = summarizeClaimToast(await api.claimAllAccountsRewards());
        pushToast(s.message, s.kind);
      }),
    [runBusy, pushToast]
  );

  const handleApplyDiscoveredTasks = useCallback(
    async (taskIds: string[], targetAccountId: string | null) => {
      try {
        if (targetAccountId) {
          const acc = accountsRef.current.find((a) => a.id === targetAccountId);
          if (acc && !acc.useGlobalConfig) {
            await api.updateAccount({ id: acc.id, taskIds });
            await api.refreshAccountTasks(acc.id).catch(() => {});
            pushToast(`已应用 ${taskIds.length} 个任务到「${acc.label}」`);
            return;
          }
        }
        const nextCfg = await api.updateGlobalConfig({
          ...configRef.current,
          sharedTaskIds: taskIds,
        });
        setConfig(nextCfg);
        await api.refreshAllTasks().catch(() => {});
        pushToast(`已应用 ${taskIds.length} 个任务并同步进度`);
      } catch (err) {
        pushToast(String(err), "error");
      }
    },
    [accountsRef, configRef, setConfig, pushToast]
  );

  const openDiscoverForGlobal = useCallback(() => {
    setDiscoverModal({
      open: true,
      targetAccountId: null,
      defaultRoomId: configRef.current.sharedRoomIds[0] ?? FALLBACK_ROOM_ID,
      description: "主页共享任务列表",
    });
  }, [configRef]);

  const openDiscoverForAccount = useCallback(
    (acc: AccountSummary) => {
      const shared = configRef.current.sharedRoomIds[0] ?? FALLBACK_ROOM_ID;
      setDiscoverModal({
        open: true,
        targetAccountId: acc.useGlobalConfig ? null : acc.id,
        defaultRoomId: acc.useGlobalConfig ? shared : acc.roomIds[0] ?? shared,
        description: acc.useGlobalConfig
          ? "主页共享任务列表"
          : `账号「${acc.label}」独立任务列表`,
      });
    },
    [configRef]
  );

  const handleManualCheckUpdate = useCallback(async () => {
    setCheckingUpdate(true);
    try {
      const res = await api.checkForUpdates();
      setUpdateInfo(res);
      if (res.hasUpdate) {
        setUpdateBannerDismissed(false);
        setUpdateModalOpen(true);
      } else {
        pushToast(`当前已是最新版本 (v${res.currentVersion})`);
      }
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setCheckingUpdate(false);
    }
  }, [pushToast]);

  const handleIgnoreUpdateVersion = useCallback((ver: string) => {
    setUpdateBannerDismissed(true);
    try {
      localStorage.setItem(IGNORED_UPDATE_KEY, ver);
    } catch {
      // ignore
    }
  }, []);

  const handleConfigSaved = useCallback(
    (cfg: GlobalConfig) => setConfig(cfg),
    [setConfig]
  );

  const handleRemoveAccount = useCallback(
    async (acc: AccountSummary) => {
      try {
        await api.removeAccount(acc.id);
        setActiveTab({ kind: "overview" });
        pushToast(`已移除账号「${acc.label}」`);
      } catch (err) {
        pushToast(`移除失败: ${err}`, "error");
      }
    },
    [pushToast]
  );

  const handleClearLogs = useCallback(async () => {
    try {
      await api.clearLogs();
      data.setLogs([]);
    } catch (err) {
      pushToast(`清空日志失败: ${err}`, "error");
    }
  }, [data, pushToast]);

  const isBusy = (key: string) => busy.has(key);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-ink">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        accounts={accounts}
        runtimes={runtimes}
        errorLogCount={errorLogCount}
        hasUpdate={Boolean(updateInfo?.hasUpdate)}
        appVersion={data.appVersion}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenAddAccount={openAddAccount}
        onToggleAccountRun={toggleAccountRun}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <PowerCountdownBanner
          countdown={data.powerCountdown}
          onCancel={() =>
            api
              .cancelPowerCountdown()
              .catch((err) => pushToast(`取消失败: ${err}`, "error"))
          }
        />

        {updateInfo?.hasUpdate && !updateBannerDismissed && (
          <UpdateBanner
            update={updateInfo}
            onOpenDetails={() => setUpdateModalOpen(true)}
            onDismiss={() => setUpdateBannerDismissed(true)}
          />
        )}

        <main className="flex-1 overflow-y-auto">
          <div
            className={`mx-auto w-full max-w-[1480px] px-4 py-5 sm:px-6 ${
              activeTab.kind === "logs" ? "h-full" : ""
            }`}
          >
            {activeTab.kind === "overview" && (
              <OverviewDashboard
                booted={data.booted}
                config={config}
                configRef={configRef}
                accounts={accounts}
                runtimes={runtimes}
                busy={busy}
                actions={accountActions}
                onConfigSaved={handleConfigSaved}
                onStartAll={handleStartAll}
                onStopAll={handleStopAll}
                onRefreshAll={handleRefreshAll}
                onClaimAll={handleClaimAll}
                onOpenAddAccount={openAddAccount}
                onOpenDiscoverGlobal={openDiscoverForGlobal}
                onNotify={pushToast}
              />
            )}

            {activeTab.kind === "account" && selectedAccount && (
              <AccountDetailView
                key={selectedAccount.id}
                account={selectedAccount}
                runtime={getRuntimeOrIdle(runtimes, selectedAccount.id)}
                globalConfig={config}
                claimingIds={claimingIds}
                isRefreshing={isBusy(`refresh:${selectedAccount.id}`)}
                isClaiming={isBusy(`claim:${selectedAccount.id}`)}
                isVerifying={isBusy(`verify:${selectedAccount.id}`)}
                isToggling={isBusy(`toggle:${selectedAccount.id}`)}
                actions={accountActions}
                onRemove={() => handleRemoveAccount(selectedAccount)}
                onOpenDiscover={() => openDiscoverForAccount(selectedAccount)}
                onBack={() => setActiveTab({ kind: "overview" })}
                onNotify={pushToast}
              />
            )}

            {activeTab.kind === "logs" && (
              <LogsView
                logs={logs}
                accounts={accounts}
                onClear={handleClearLogs}
                onNotify={pushToast}
              />
            )}

            {activeTab.kind === "settings" && (
              <SettingsView
                appVersion={data.appVersion}
                config={config}
                configRef={configRef}
                checkingUpdate={checkingUpdate}
                onCheckUpdate={handleManualCheckUpdate}
                onConfigSaved={handleConfigSaved}
                onNotify={pushToast}
              />
            )}
          </div>
        </main>
      </div>

      <UpdateModal
        open={updateModalOpen}
        update={updateInfo}
        onClose={() => setUpdateModalOpen(false)}
        onIgnoreVersion={handleIgnoreUpdateVersion}
      />

      <AddAccountModal
        open={addAccountOpen}
        targetAccountId={reauthTarget?.id ?? null}
        targetAccountLabel={reauthTarget?.label ?? null}
        onClose={() => setAddAccountOpen(false)}
        onSuccess={(acc) => {
          pushToast(`账号「${acc.label}」已保存`);
          if (!reauthTarget) setActiveTab({ kind: "overview" });
        }}
      />

      <TaskDiscoveryModal
        open={discoverModal.open}
        defaultRoomId={discoverModal.defaultRoomId}
        previewAccountId={
          discoverModal.targetAccountId ?? selectedAccount?.id ?? accounts[0]?.id ?? null
        }
        targetDescription={discoverModal.description}
        onClose={() => setDiscoverModal((p) => ({ ...p, open: false }))}
        onApply={(ids) => handleApplyDiscoveredTasks(ids, discoverModal.targetAccountId)}
      />

      <Toaster toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
