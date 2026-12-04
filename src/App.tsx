import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { AccountDetailView } from "./components/AccountDetailView";
import { AddAccountModal } from "./components/AddAccountModal";
import { LogsView } from "./components/LogsView";
import {
  ONBOARDING_DONE_KEY,
  OnboardingTour,
  TOUR_STEPS,
} from "./components/OnboardingTour";
import { OverviewDashboard } from "./components/overview/OverviewDashboard";
import { ParamsDrawer } from "./components/overview/ParamsDrawer";
import { PowerCountdownBanner } from "./components/PowerCountdownBanner";
import { Sidebar, type ActiveTab } from "./components/Sidebar";
import { SettingsView } from "./components/SettingsView";
import { TaskDiscoveryModal } from "./components/TaskDiscoveryModal";
import { Toaster, useToasts } from "./components/Toaster";
import { UpdateBanner } from "./components/UpdateBanner";
import { UpdateModal } from "./components/UpdateModal";
import { useAppData } from "./hooks/useAppData";
import { saveGlobalConfigPatch } from "./hooks/useAutoConfig";
import { appStore } from "./store/appStore";
import type {
  AccountSummary,
  MissionRewardClaimResult,
  UpdateCheckResult,
} from "./types";
import { isRuntimeActive } from "./utils/format";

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
    return { message: "暂无可领取奖励", kind: "info" };
  }
  const newlyClaimed = results.filter((r) => r.success && !r.skipped).length;
  const alreadyClaimed = results.filter((r) => r.success && r.skipped).length;
  const failed = results.filter((r) => !r.success && !r.skipped).length;

  if (failed > 0) {
    return {
      message: `领奖完成：成功 ${newlyClaimed}，已领 ${alreadyClaimed}，失败 ${failed}`,
      kind: "error",
    };
  }
  if (newlyClaimed > 0) {
    return {
      message:
        alreadyClaimed > 0
          ? `已领取 ${newlyClaimed} 个奖励（另有 ${alreadyClaimed} 个此前已领）`
          : `已领取 ${newlyClaimed} 个奖励`,
      kind: "info",
    };
  }
  if (alreadyClaimed > 0) {
    return { message: `${alreadyClaimed} 个奖励此前均已领取`, kind: "info" };
  }
  return { message: "暂无满足条件的待领奖励", kind: "info" };
}

function readIgnoredVersion(): string | null {
  try {
    return localStorage.getItem(IGNORED_UPDATE_KEY);
  } catch {
    return null;
  }
}

function devThemeOverride(): "light" | "dark" | null {
  if (!import.meta.env.DEV) return null;
  const t = new URLSearchParams(window.location.search).get("theme");
  return t === "dark" || t === "light" ? t : null;
}

function devInitialTab(): ActiveTab {
  if (!import.meta.env.DEV) return { kind: "overview" };
  const v = new URLSearchParams(window.location.search).get("view") ?? "";
  if (v === "logs" || v === "settings") return { kind: v };
  if (v.startsWith("account:")) return { kind: "account", accountId: v.slice(8) };
  return { kind: "overview" };
}

function devInitialTourStep(): number | null {
  if (!import.meta.env.DEV) return null;
  const raw = new URLSearchParams(window.location.search).get("tour");
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, TOUR_STEPS.length - 1) : 0;
}

function devQueryFlag(key: string, expected = "1"): boolean {
  if (!import.meta.env.DEV) return false;
  return new URLSearchParams(window.location.search).get(key) === expected;
}

function isOnboardingDone(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === "1";
  } catch {
    return true;
  }
}

export default function App() {
  const { toasts, push: pushToast, dismiss: dismissToast } = useToasts();
  const data = useAppData((msg) => pushToast(msg, "error"));
  const { config, accounts, configRef, accountsRef } = data;

  const [activeTab, setActiveTab] = useState<ActiveTab>(devInitialTab);

  // ---- Update check ----
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  // ---- Busy flags ----
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [claimingIds, setClaimingIds] = useState<ReadonlySet<string>>(() => new Set());

  // ---- Onboarding Tour ----
  const initialDevTour = useMemo(devInitialTourStep, []);
  const [tourOpen, setTourOpen] = useState<boolean>(initialDevTour !== null);
  const [tourStep, setTourStep] = useState<number>(initialDevTour ?? 0);
  const autoTourCheckedRef = useRef(false);

  // ---- Modals & Drawers ----
  const [paramsOpen, setParamsOpen] = useState(() => devQueryFlag("drawer", "params"));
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
    description: "全局任务列表",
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

  const handleToggleTheme = useCallback(() => {
    const nextTheme = configRef.current.theme === "dark" ? "light" : "dark";
    void saveGlobalConfigPatch({ theme: nextTheme }, (err) =>
      pushToast(`主题保存失败: ${err}`, "error")
    );
  }, [configRef, pushToast]);

  // ---- Silent background update check on startup (respects autoCheckUpdates toggle) ----
  const autoUpdateCheckedRef = useRef(false);
  useEffect(() => {
    if (!data.booted || autoUpdateCheckedRef.current) return;
    autoUpdateCheckedRef.current = true;
    const forceDevModal = devQueryFlag("update", "modal");
    if (!forceDevModal && config.autoCheckUpdates === false) return;

    let cancelled = false;
    api
      .checkForUpdates()
      .then((res) => {
        if (cancelled || !res.hasUpdate) return;
        setUpdateInfo(res);
        if (forceDevModal) {
          setUpdateBannerDismissed(false);
          setUpdateModalOpen(true);
        } else if (readIgnoredVersion() === res.latestVersion) {
          setUpdateBannerDismissed(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [data.booted, config.autoCheckUpdates]);

  // ---- Auto-open onboarding tour on first launch ----
  useEffect(() => {
    if (!data.booted || autoTourCheckedRef.current) return;
    autoTourCheckedRef.current = true;
    if (initialDevTour !== null) return;
    if (import.meta.env.DEV && window.location.search.length > 1) return;
    if (isOnboardingDone()) return;
    const t = window.setTimeout(() => {
      setTourStep(0);
      setTourOpen(true);
    }, 400);
    return () => window.clearTimeout(t);
  }, [data.booted, initialDevTour]);

  const handleStartTour = useCallback(() => {
    setUpdateModalOpen(false);
    setAddAccountOpen(false);
    setParamsOpen(false);
    setDiscoverModal((p) => ({ ...p, open: false }));
    setTourStep(0);
    setTourOpen(true);
  }, []);

  const handleFinishTour = useCallback(() => {
    setTourOpen(false);
    try {
      localStorage.setItem(ONBOARDING_DONE_KEY, "1");
    } catch {
      // ignore
    }
    setActiveTab({ kind: "overview" });
  }, []);

  // ---- Redirect home if selected account was removed ----
  const selectedAccount = useMemo(() => {
    if (activeTab.kind !== "account") return null;
    return accounts.find((a) => a.id === activeTab.accountId) ?? null;
  }, [activeTab, accounts]);

  useEffect(() => {
    if (data.booted && activeTab.kind === "account" && !selectedAccount) {
      setActiveTab({ kind: "overview" });
    }
  }, [data.booted, activeTab, selectedAccount]);

  // ---- Async action plumbing ----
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
      start: (id) =>
        void runBusy(`toggle:${id}`, async () => {
          const revert = appStore.optimisticSetStatus([id], "starting");
          try {
            await api.startAccount(id);
          } catch (err) {
            revert();
            throw err;
          }
        }),
      stop: (id) =>
        void runBusy(`toggle:${id}`, async () => {
          const revert = appStore.optimisticSetStatus([id], "stopping");
          try {
            await api.stopAccount(id);
          } catch (err) {
            revert();
            throw err;
          }
        }),
      refresh: (id) =>
        void runBusy(`refresh:${id}`, async () => {
          await api.refreshAccountTasks(id);
          pushToast("进度已刷新");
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
      void runBusy("all:start", async () => {
        const eligibleIds = accountsRef.current
          .filter(
            (a) =>
              a.enabled &&
              a.hasCookie &&
              a.authStatus !== "expired" &&
              !isRuntimeActive(appStore.getAccountRuntime(a.id))
          )
          .map((a) => a.id);
        const revert = appStore.optimisticSetStatus(eligibleIds, "starting");
        try {
          const res = await api.startAllAccounts();
          if (res.length === 0) {
            revert();
            pushToast("没有可启动的账号");
            return;
          }
          const errs = res.filter(([, e]) => e !== null);
          if (errs.length > 0) {
            revert(errs.map(([id]) => id));
          }
          if (errs.length === 0) pushToast(`已启动 ${res.length} 个账号`);
          else
            pushToast(
              `${res.length - errs.length}/${res.length} 个已启动，失败：${errs[0][1]}`,
              "error"
            );
        } catch (err) {
          revert();
          throw err;
        }
      }),
    [accountsRef, runBusy, pushToast]
  );

  const handleStopAll = useCallback(
    () =>
      void runBusy("all:stop", async () => {
        const activeIds = accountsRef.current
          .filter((a) => isRuntimeActive(appStore.getAccountRuntime(a.id)))
          .map((a) => a.id);
        const revert = appStore.optimisticSetStatus(activeIds, "stopping");
        try {
          await api.stopAllAccounts();
          pushToast("已停止全部账号");
        } catch (err) {
          revert();
          throw err;
        }
      }),
    [accountsRef, runBusy, pushToast]
  );

  const handleRefreshAll = useCallback(
    () =>
      void runBusy("all:refresh", async () => {
        const count = await api.refreshAllTasks();
        pushToast(`已刷新 ${count} 个账号进度`);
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
        const saved = await saveGlobalConfigPatch({ sharedTaskIds: taskIds }, (err) =>
          pushToast(String(err), "error")
        );
        if (!saved) return;
        await api.refreshAllTasks().catch(() => {});
        pushToast(`已应用 ${taskIds.length} 个任务`);
      } catch (err) {
        pushToast(String(err), "error");
      }
    },
    [accountsRef, pushToast]
  );

  const openDiscoverForGlobal = useCallback(() => {
    setDiscoverModal({
      open: true,
      targetAccountId: null,
      defaultRoomId: configRef.current.sharedRoomIds[0] ?? FALLBACK_ROOM_ID,
      description: "全局任务列表",
    });
  }, [configRef]);

  const openDiscoverForAccount = useCallback(
    (acc: AccountSummary) => {
      const shared = configRef.current.sharedRoomIds[0] ?? FALLBACK_ROOM_ID;
      setDiscoverModal({
        open: true,
        targetAccountId: acc.useGlobalConfig ? null : acc.id,
        defaultRoomId: acc.useGlobalConfig ? shared : acc.roomIds[0] ?? shared,
        description: acc.useGlobalConfig ? "全局任务列表" : `「${acc.label}」独立任务`,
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
        pushToast(`已是最新版 v${res.currentVersion}`);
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

  const handleRemoveAccount = useCallback(
    async (acc: AccountSummary) => {
      try {
        await api.removeAccount(acc.id);
        setActiveTab({ kind: "overview" });
        pushToast(`已移除「${acc.label}」`);
      } catch (err) {
        pushToast(`移除失败: ${err}`, "error");
      }
    },
    [pushToast]
  );

  const handleClearLogs = useCallback(async () => {
    try {
      await api.clearLogs();
      data.clearLogsLocal();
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
            onNotify={pushToast}
          />
        )}

        <main className="flex-1 overflow-y-auto">
          {activeTab.kind === "overview" && (
            <OverviewDashboard
              booted={data.booted}
              config={config}
              accounts={accounts}
              busy={busy}
              actions={accountActions}
              onStartAll={handleStartAll}
              onStopAll={handleStopAll}
              onRefreshAll={handleRefreshAll}
              onClaimAll={handleClaimAll}
              onOpenAddAccount={openAddAccount}
              onOpenDiscoverGlobal={openDiscoverForGlobal}
              onOpenParams={() => setParamsOpen(true)}
              onStartTour={handleStartTour}
            />
          )}

          {activeTab.kind === "account" && selectedAccount && (
            <AccountDetailView
              key={selectedAccount.id}
              account={selectedAccount}
              globalConfig={config}
              claimingIds={claimingIds}
              isRefreshing={isBusy("all:refresh") || isBusy(`refresh:${selectedAccount.id}`)}
              isClaiming={isBusy("all:claim") || isBusy(`claim:${selectedAccount.id}`)}
              isVerifying={isBusy(`verify:${selectedAccount.id}`)}
              isToggling={isBusy("all:stop") || isBusy(`toggle:${selectedAccount.id}`)}
              actions={accountActions}
              onRemove={() => handleRemoveAccount(selectedAccount)}
              onOpenDiscover={() => openDiscoverForAccount(selectedAccount)}
              onBack={() => setActiveTab({ kind: "overview" })}
              onNotify={pushToast}
            />
          )}

          {activeTab.kind === "logs" && (
            <LogsView
              accounts={accounts}
              onClear={handleClearLogs}
              onNotify={pushToast}
            />
          )}

          {activeTab.kind === "settings" && (
            <SettingsView
              appVersion={data.appVersion}
              config={config}
              checkingUpdate={checkingUpdate}
              onCheckUpdate={handleManualCheckUpdate}
              onStartTour={handleStartTour}
              onNotify={pushToast}
            />
          )}
        </main>
      </div>

      <ParamsDrawer
        open={paramsOpen}
        onClose={() => setParamsOpen(false)}
        config={config}
        onOpenDiscover={openDiscoverForGlobal}
        onNotify={pushToast}
      />

      <UpdateModal
        open={updateModalOpen}
        update={updateInfo}
        onClose={() => setUpdateModalOpen(false)}
        onIgnoreVersion={handleIgnoreUpdateVersion}
        onNotify={pushToast}
      />

      <AddAccountModal
        open={addAccountOpen}
        targetAccountId={reauthTarget?.id ?? null}
        targetAccountLabel={reauthTarget?.label ?? null}
        onClose={() => setAddAccountOpen(false)}
        onSuccess={(acc) => {
          pushToast(`已保存「${acc.label}」`);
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

      <OnboardingTour
        open={tourOpen}
        stepIndex={tourStep}
        onStepChange={setTourStep}
        onFinish={handleFinishTour}
        onNavigateTab={setActiveTab}
      />

      <Toaster toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
