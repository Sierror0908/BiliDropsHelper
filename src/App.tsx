import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Sparkles, X, XCircle } from "lucide-react";
import { api, events } from "./api";
import { AccountDetailView } from "./components/AccountDetailView";
import { AddAccountModal } from "./components/AddAccountModal";
import { LogsView } from "./components/LogsView";
import { OverviewDashboard } from "./components/OverviewDashboard";
import { PowerCountdownBanner } from "./components/PowerCountdownBanner";
import { Sidebar, type ActiveTab } from "./components/Sidebar";
import { SettingsView } from "./components/SettingsView";
import { TaskDiscoveryModal } from "./components/TaskDiscoveryModal";
import { UpdateModal } from "./components/UpdateModal";
import type {
  AccountRuntimeSnapshot,
  AccountSummary,
  GlobalConfig,
  LogEntry,
  MissionRewardClaimResult,
  PowerCountdownState,
  UpdateCheckResult,
} from "./types";
import { getRuntimeOrIdle } from "./utils/format";

const DEFAULT_CONFIG: GlobalConfig = {
  sharedRoomIds: [23612045],
  sharedTaskIds: [],
  defaultThreadCount: 60,
  reconnectDelaySeconds: 8,
  taskQueryIntervalSeconds: 5,
  staggerMs: 400,
  notifyUrls: [],
  notifyOnTaskComplete: true,
  notifyOnAuthExpired: true,
  autoClaimRewards: false,
  powerAction: "none",
  powerActionDelaySeconds: 60,
  minimizeToTray: true,
  theme: "light",
  developerMode: false,
  verboseLogs: false,
};

interface ToastItem {
  id: number;
  message: string;
  kind: "info" | "error";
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
    return {
      message: `所选 ${alreadyClaimed} 个奖励均已领取`,
      kind: "info",
    };
  }
  return { message: "当前暂无满足条件的待领奖励", kind: "info" };
}

function toggleSet(set: Set<string>, id: string, add: boolean): Set<string> {
  const next = new Set(set);
  if (add) next.add(id);
  else next.delete(id);
  return next;
}

export default function App() {
  const [appVersion, setAppVersion] = useState("1.0.2");
  const [config, setConfig] = useState<GlobalConfig>(DEFAULT_CONFIG);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [runtimes, setRuntimes] = useState<
    Record<string, AccountRuntimeSnapshot>
  >({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [powerCountdown, setPowerCountdown] =
    useState<PowerCountdownState | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>({ kind: "overview" });

  // Fine-grained loading feedback states for every async action
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [claimingAll, setClaimingAll] = useState(false);
  const [togglingAll, setTogglingAll] = useState(false);
  const [refreshingAccounts, setRefreshingAccounts] = useState<Set<string>>(
    new Set()
  );
  const [claimingAccounts, setClaimingAccounts] = useState<Set<string>>(
    new Set()
  );
  const [verifyingAccounts, setVerifyingAccounts] = useState<Set<string>>(
    new Set()
  );
  const [togglingAccounts, setTogglingAccounts] = useState<Set<string>>(
    new Set()
  );
  const [claimingIds, setClaimingIds] = useState<Set<string>>(new Set());

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Modals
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
    defaultRoomId: 23612045,
    description: "主页共享任务列表",
  });

  const theme: "light" | "dark" = config.theme === "dark" ? "dark" : "light";

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.remove("dark");
      root.classList.add("light");
    }
  }, [theme]);

  const pushToast = useCallback(
    (message: string, kind: "info" | "error" = "info") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    const unlisteners: (() => void)[] = [];

    (async () => {
      try {
        const boot = await api.bootstrap();
        if (!mounted) return;
        setAppVersion(boot.appVersion || "1.0.2");
        setConfig(boot.config);
        setAccounts(boot.accounts);
        setRuntimes(boot.runtimes);
        setLogs(boot.logs);
        setPowerCountdown(boot.powerCountdown);
      } catch (err) {
        pushToast(`初始化失败: ${err}`, "error");
      }

      // Silent background update check on startup
      api
        .checkForUpdates()
        .then((res) => {
          if (!mounted || !res.hasUpdate) return;
          setUpdateInfo(res);
          try {
            const ignored = localStorage.getItem("bdh_ignored_update_version");
            if (ignored === res.latestVersion) {
              setUpdateBannerDismissed(true);
            }
          } catch {
            // ignore
          }
        })
        .catch(() => {
          // Stay silent on offline/network errors during startup
        });

      const u1 = await events.onRuntimeUpdated((snap) => {
        setRuntimes((prev) => ({ ...prev, [snap.accountId]: snap }));
      });
      const u2 = await events.onAccountsUpdated((list) => {
        setAccounts(list);
      });
      const u3 = await events.onConfigUpdated((cfg) => {
        setConfig(cfg);
      });
      const u4 = await events.onLogEntry((entry) => {
        setLogs((prev) => {
          const next = [...prev, entry];
          return next.length > 600 ? next.slice(next.length - 600) : next;
        });
      });
      const u5 = await events.onPowerCountdown((st) => {
        setPowerCountdown(st.active ? st : null);
      });

      if (!mounted) {
        u1();
        u2();
        u3();
        u4();
        u5();
      } else {
        unlisteners.push(u1, u2, u3, u4, u5);
      }
    })();

    return () => {
      mounted = false;
      unlisteners.forEach((fn) => fn());
    };
  }, [pushToast]);

  const handleToggleTheme = async () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const nextCfg = { ...config, theme: nextTheme };
    setConfig(nextCfg);
    try {
      await api.updateGlobalConfig(nextCfg);
    } catch {
      // Ignore save race
    }
  };

  const errorLogCount = useMemo(
    () => logs.filter((l) => l.level === "error").length,
    [logs]
  );

  const selectedAccount = useMemo(() => {
    if (activeTab.kind !== "account") return null;
    return accounts.find((a) => a.id === activeTab.accountId) ?? null;
  }, [activeTab, accounts]);

  const handleStartAccount = async (accountId: string) => {
    setTogglingAccounts((s) => toggleSet(s, accountId, true));
    try {
      await api.startAccount(accountId);
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setTogglingAccounts((s) => toggleSet(s, accountId, false));
    }
  };

  const handleStopAccount = async (accountId: string) => {
    setTogglingAccounts((s) => toggleSet(s, accountId, true));
    try {
      await api.stopAccount(accountId);
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setTogglingAccounts((s) => toggleSet(s, accountId, false));
    }
  };

  const handleStartAll = async () => {
    setTogglingAll(true);
    try {
      const res = await api.startAllAccounts();
      const errs = res.filter(([, e]) => e !== null);
      if (errs.length === 0) {
        pushToast(`已启动全部 ${res.length} 个账号`);
      } else {
        pushToast(`部分启动失败: ${errs[0][1]}`, "error");
      }
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setTogglingAll(false);
    }
  };

  const handleStopAll = async () => {
    setTogglingAll(true);
    try {
      await api.stopAllAccounts();
      pushToast("已停止全部账号");
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setTogglingAll(false);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshingAll(true);
    try {
      const count = await api.refreshAllTasks();
      pushToast(`已刷新 ${count} 个账号的任务进度`);
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleRefreshOne = async (accountId: string) => {
    setRefreshingAccounts((s) => toggleSet(s, accountId, true));
    try {
      await api.refreshAccountTasks(accountId);
      pushToast("任务进度已刷新");
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setRefreshingAccounts((s) => toggleSet(s, accountId, false));
    }
  };

  const handleVerifyOne = async (accountId: string) => {
    setVerifyingAccounts((s) => toggleSet(s, accountId, true));
    try {
      const a = await api.verifyAccount(accountId);
      pushToast(
        a.authStatus === "valid"
          ? "登录状态有效"
          : "登录已失效，请重新扫码",
        a.authStatus === "valid" ? "info" : "error"
      );
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setVerifyingAccounts((s) => toggleSet(s, accountId, false));
    }
  };

  const handleClaimAccount = async (
    accountId: string,
    specificTaskIds?: string[]
  ) => {
    const ids = specificTaskIds ?? [];
    setClaimingAccounts((s) => toggleSet(s, accountId, true));
    if (ids.length > 0) {
      setClaimingIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });
    }
    try {
      const results = await api.claimAccountRewards(
        accountId,
        specificTaskIds ?? null
      );
      const summary = summarizeClaimToast(results);
      pushToast(summary.message, summary.kind);
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setClaimingAccounts((s) => toggleSet(s, accountId, false));
      if (ids.length > 0) {
        setClaimingIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      }
    }
  };

  const handleClaimAll = async () => {
    setClaimingAll(true);
    try {
      const results = await api.claimAllAccountsRewards();
      const summary = summarizeClaimToast(results);
      pushToast(summary.message, summary.kind);
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setClaimingAll(false);
    }
  };

  const handleApplyDiscoveredTasks = async (taskIds: string[]) => {
    try {
      if (discoverModal.targetAccountId) {
        const acc = accounts.find((a) => a.id === discoverModal.targetAccountId);
        if (acc && !acc.useGlobalConfig) {
          await api.updateAccount({ id: acc.id, taskIds });
          await api.refreshAccountTasks(acc.id).catch(() => {});
          pushToast(`已应用 ${taskIds.length} 个任务到「${acc.label}」`);
          return;
        }
      }
      const nextCfg = await api.updateGlobalConfig({
        ...config,
        sharedTaskIds: taskIds,
      });
      setConfig(nextCfg);
      await api.refreshAllTasks().catch(() => {});
      pushToast(`已应用 ${taskIds.length} 个任务并同步进度`);
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const openDiscoverForGlobal = () => {
    setDiscoverModal({
      open: true,
      targetAccountId: null,
      defaultRoomId: config.sharedRoomIds[0] ?? 23612045,
      description: "主页共享任务列表",
    });
  };

  const openDiscoverForAccount = (acc: AccountSummary) => {
    const rid = acc.useGlobalConfig
      ? config.sharedRoomIds[0] ?? 23612045
      : acc.roomIds[0] ?? 23612045;
    setDiscoverModal({
      open: true,
      targetAccountId: acc.useGlobalConfig ? null : acc.id,
      defaultRoomId: rid,
      description: acc.useGlobalConfig
        ? "主页共享任务列表"
        : `账号「${acc.label}」独立任务列表`,
    });
  };

  const handleManualCheckUpdate = async () => {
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
  };

  const handleIgnoreUpdateVersion = (ver: string) => {
    setUpdateBannerDismissed(true);
    try {
      localStorage.setItem("bdh_ignored_update_version", ver);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-ink transition-colors">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        accounts={accounts}
        runtimes={runtimes}
        errorLogCount={errorLogCount}
        hasUpdate={Boolean(updateInfo?.hasUpdate)}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenAddAccount={() => {
          setReauthTarget(null);
          setAddAccountOpen(true);
        }}
        onToggleAccountRun={(id, isRunning) =>
          isRunning ? handleStopAccount(id) : handleStartAccount(id)
        }
      />

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <PowerCountdownBanner
          countdown={powerCountdown}
          onCancel={() => api.cancelPowerCountdown().catch(() => {})}
        />

        {updateInfo?.hasUpdate && !updateBannerDismissed && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pink-400/30 bg-gradient-to-r from-pink-500/12 via-sky-500/10 to-pink-500/12 px-6 py-2.5 text-sm">
            <div className="flex items-center gap-2 text-ink">
              <Sparkles className="h-4 w-4 shrink-0 text-pink-500" />
              <span>
                发现新版本{" "}
                <strong className="font-mono text-pink-600 dark:text-pink-300">
                  v{updateInfo.latestVersion}
                </strong>
                <span className="ml-1.5 text-xs text-muted">
                  （当前 v{updateInfo.currentVersion}）
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUpdateModalOpen(true)}
                className="surface-card rounded-lg px-3 py-1 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                查看更新日志
              </button>
              <button
                type="button"
                onClick={() =>
                  api
                    .openExternalUrl(
                      updateInfo.downloadUrl || updateInfo.releaseUrl
                    )
                    .catch(() => {})
                }
                className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#fb7299] to-[#00aeec] px-3 py-1 text-xs font-semibold text-white hover:brightness-105 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                下载新版
              </button>
              <button
                type="button"
                onClick={() => setUpdateBannerDismissed(true)}
                className="rounded-lg p-1 text-muted hover:bg-slate-500/10 hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto px-7 py-6">
          {activeTab.kind === "overview" && (
            <OverviewDashboard
              config={config}
              accounts={accounts}
              runtimes={runtimes}
              refreshingAll={refreshingAll}
              claimingAll={claimingAll}
              togglingAll={togglingAll}
              refreshingAccounts={refreshingAccounts}
              claimingAccounts={claimingAccounts}
              togglingAccounts={togglingAccounts}
              onConfigSaved={setConfig}
              onStartAll={handleStartAll}
              onStopAll={handleStopAll}
              onRefreshAll={handleRefreshAll}
              onClaimAll={handleClaimAll}
              onOpenAddAccount={() => {
                setReauthTarget(null);
                setAddAccountOpen(true);
              }}
              onOpenDiscoverGlobal={openDiscoverForGlobal}
              onSelectAccount={(accountId) =>
                setActiveTab({ kind: "account", accountId })
              }
              onStartAccount={handleStartAccount}
              onStopAccount={handleStopAccount}
              onRefreshAccount={handleRefreshOne}
              onClaimAccount={(id) => handleClaimAccount(id)}
              onReauthAccount={(acc) => {
                setReauthTarget(acc);
                setAddAccountOpen(true);
              }}
              onNotify={pushToast}
            />
          )}

          {activeTab.kind === "account" && selectedAccount && (
            <AccountDetailView
              account={selectedAccount}
              runtime={getRuntimeOrIdle(runtimes, selectedAccount.id)}
              globalConfig={config}
              claimingIds={claimingIds}
              isRefreshing={refreshingAccounts.has(selectedAccount.id)}
              isClaiming={claimingAccounts.has(selectedAccount.id)}
              isVerifying={verifyingAccounts.has(selectedAccount.id)}
              isToggling={togglingAccounts.has(selectedAccount.id)}
              onStart={() => handleStartAccount(selectedAccount.id)}
              onStop={() => handleStopAccount(selectedAccount.id)}
              onRefreshTasks={() => handleRefreshOne(selectedAccount.id)}
              onClaimTasks={(ids) => handleClaimAccount(selectedAccount.id, ids)}
              onVerify={() => handleVerifyOne(selectedAccount.id)}
              onReauth={() => {
                setReauthTarget(selectedAccount);
                setAddAccountOpen(true);
              }}
              onRemove={async () => {
                await api.removeAccount(selectedAccount.id);
                setActiveTab({ kind: "overview" });
                pushToast(`已移除账号「${selectedAccount.label}」`);
              }}
              onOpenDiscover={() => openDiscoverForAccount(selectedAccount)}
              onNotify={pushToast}
            />
          )}

          {activeTab.kind === "logs" && (
            <LogsView
              logs={logs}
              accounts={accounts}
              onClear={async () => {
                await api.clearLogs();
                setLogs([]);
              }}
              onNotify={(m) => pushToast(m)}
            />
          )}

          {activeTab.kind === "settings" && (
            <SettingsView
              appVersion={appVersion}
              config={config}
              checkingUpdate={checkingUpdate}
              onCheckUpdate={handleManualCheckUpdate}
              onConfigSaved={setConfig}
              onNotify={pushToast}
            />
          )}
        </main>
      </div>

      {/* Update Details Modal */}
      <UpdateModal
        open={updateModalOpen}
        update={updateInfo}
        onClose={() => setUpdateModalOpen(false)}
        onIgnoreVersion={handleIgnoreUpdateVersion}
      />

      {/* Add / Reauth Account Modal */}
      <AddAccountModal
        open={addAccountOpen}
        targetAccountId={reauthTarget?.id ?? null}
        targetAccountLabel={reauthTarget?.label ?? null}
        onClose={() => setAddAccountOpen(false)}
        onSuccess={(acc) => {
          pushToast(`账号「${acc.label}」已保存`);
          setActiveTab({ kind: "overview" });
        }}
      />

      {/* Task Discovery Modal */}
      <TaskDiscoveryModal
        open={discoverModal.open}
        defaultRoomId={discoverModal.defaultRoomId}
        previewAccountId={selectedAccount?.id ?? accounts[0]?.id ?? null}
        targetDescription={discoverModal.description}
        onClose={() => setDiscoverModal((p) => ({ ...p, open: false }))}
        onApply={handleApplyDiscoveredTasks}
      />

      {/* Non-blocking Toasts */}
      <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`surface-card pointer-events-auto flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-xl ${
              t.kind === "error"
                ? "border-rose-500/50 text-rose-600 dark:text-rose-300"
                : "text-ink"
            }`}
          >
            {t.kind === "error" ? (
              <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
