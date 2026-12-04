import { useSyncExternalStore } from "react";
import type {
  AccountRuntimeSnapshot,
  AccountSummary,
  GlobalConfig,
  LogEntry,
  PowerCountdownState,
} from "../types";
import { getRuntimeOrIdle } from "../utils/format";

export const MAX_LOG_ENTRIES = 600;

export const DEFAULT_CONFIG: GlobalConfig = {
  sharedRoomIds: [23612045],
  sharedTaskIds: [],
  defaultThreadCount: 60,
  reconnectDelaySeconds: 8,
  taskQueryIntervalSeconds: 5,
  staggerMs: 1000,
  notifyUrls: [],
  notifyOnTaskComplete: true,
  notifyOnAuthExpired: true,
  autoClaimRewards: true,
  powerAction: "none",
  powerActionDelaySeconds: 60,
  minimizeToTray: true,
  theme: "light",
  developerMode: false,
  verboseLogs: false,
  autoCheckUpdates: true,
};

type Listener = () => void;

export interface CoreSnapshot {
  booted: boolean;
  appVersion: string;
  config: GlobalConfig;
  accounts: AccountSummary[];
  powerCountdown: PowerCountdownState | null;
}

/**
 * Granular external store separating low-frequency core state, per-account runtime
 * telemetry, and streaming logs so 250ms heartbeat/log flushes never re-render
 * unrelated views (e.g. SettingsView, Sidebar shell, or untouched account rows).
 */
class AppStore {
  private core: CoreSnapshot = {
    booted: false,
    appVersion: "",
    config: DEFAULT_CONFIG,
    accounts: [],
    powerCountdown: null,
  };
  private runtimes: Record<string, AccountRuntimeSnapshot> = {};
  private logs: LogEntry[] = [];
  private errorLogCount = 0;

  private coreListeners = new Set<Listener>();
  private runtimesListeners = new Set<Listener>();
  private accountRuntimeListeners = new Map<string, Set<Listener>>();
  private logsListeners = new Set<Listener>();
  private errorCountListeners = new Set<Listener>();

  getCore = (): CoreSnapshot => this.core;
  getRuntimes = (): Record<string, AccountRuntimeSnapshot> => this.runtimes;
  getAccountRuntime = (accountId: string): AccountRuntimeSnapshot =>
    getRuntimeOrIdle(this.runtimes, accountId);
  getLogs = (): LogEntry[] => this.logs;
  getErrorLogCount = (): number => this.errorLogCount;

  subscribeCore = (l: Listener): (() => void) => {
    this.coreListeners.add(l);
    return () => this.coreListeners.delete(l);
  };

  subscribeRuntimes = (l: Listener): (() => void) => {
    this.runtimesListeners.add(l);
    return () => this.runtimesListeners.delete(l);
  };

  subscribeAccountRuntime = (accountId: string, l: Listener): (() => void) => {
    let set = this.accountRuntimeListeners.get(accountId);
    if (!set) {
      set = new Set();
      this.accountRuntimeListeners.set(accountId, set);
    }
    set.add(l);
    return () => {
      set?.delete(l);
      if (set && set.size === 0) {
        this.accountRuntimeListeners.delete(accountId);
      }
    };
  };

  subscribeLogs = (l: Listener): (() => void) => {
    this.logsListeners.add(l);
    return () => this.logsListeners.delete(l);
  };

  subscribeErrorLogCount = (l: Listener): (() => void) => {
    this.errorCountListeners.add(l);
    return () => this.errorCountListeners.delete(l);
  };

  private emit(set: Set<Listener>) {
    set.forEach((fn) => fn());
  }

  private recomputeErrorCount() {
    let count = 0;
    for (let i = 0; i < this.logs.length; i++) {
      if (this.logs[i].level === "error") count += 1;
    }
    if (count !== this.errorLogCount) {
      this.errorLogCount = count;
      this.emit(this.errorCountListeners);
    }
  }

  setCorePatch(patch: Partial<CoreSnapshot>) {
    this.core = { ...this.core, ...patch };
    this.emit(this.coreListeners);
  }

  setConfig(config: GlobalConfig) {
    this.setCorePatch({ config });
  }

  setAccounts(accounts: AccountSummary[]) {
    this.setCorePatch({ accounts });
  }

  setPowerCountdown(powerCountdown: PowerCountdownState | null) {
    this.setCorePatch({ powerCountdown });
  }

  replaceRuntimes(next: Record<string, AccountRuntimeSnapshot>) {
    const prevKeys = Object.keys(this.runtimes);
    const nextKeys = Object.keys(next);
    this.runtimes = next;
    this.emit(this.runtimesListeners);
    const touched = new Set<string>([...prevKeys, ...nextKeys]);
    touched.forEach((id) => {
      const set = this.accountRuntimeListeners.get(id);
      if (set) this.emit(set);
    });
  }

  mergeRuntimes(batch: Map<string, AccountRuntimeSnapshot>) {
    if (batch.size === 0) return;
    const next = { ...this.runtimes };
    const touched: string[] = [];
    batch.forEach((snap, id) => {
      next[id] = snap;
      touched.push(id);
    });
    this.runtimes = next;
    this.emit(this.runtimesListeners);
    for (const id of touched) {
      const set = this.accountRuntimeListeners.get(id);
      if (set) this.emit(set);
    }
  }

  /**
   * Synchronously applies an optimistic status transition (e.g. `starting` / `stopping`)
   * on pointer click so buttons and status badges respond on the very next frame (<16ms).
   * Returns a rollback closure that restores prior status only for accounts still in the
   * optimistic state (never clobbering real backend events that arrived in the meantime).
   */
  optimisticSetStatus(
    accountIds: string[],
    status: AccountRuntimeSnapshot["status"]
  ): (onlyIds?: string[]) => void {
    if (accountIds.length === 0) return () => {};
    const prevMap = new Map<string, AccountRuntimeSnapshot>();
    const next = { ...this.runtimes };
    const touched: string[] = [];

    for (const id of accountIds) {
      const cur = getRuntimeOrIdle(this.runtimes, id);
      if (cur.status === status) continue;
      prevMap.set(id, cur);
      next[id] = { ...cur, status, errorMessage: status === "starting" ? null : cur.errorMessage };
      touched.push(id);
    }

    if (touched.length === 0) return () => {};
    this.runtimes = next;
    this.emit(this.runtimesListeners);
    for (const id of touched) {
      const set = this.accountRuntimeListeners.get(id);
      if (set) this.emit(set);
    }

    return (onlyIds?: string[]) => {
      const targetIds = onlyIds ?? Array.from(prevMap.keys());
      const reverted = { ...this.runtimes };
      const changed: string[] = [];
      for (const id of targetIds) {
        const prev = prevMap.get(id);
        if (!prev) continue;
        // Only revert if still holding our optimistic status (don't overwrite newer backend state)
        if (reverted[id]?.status === status) {
          reverted[id] = prev;
          changed.push(id);
        }
      }
      if (changed.length === 0) return;
      this.runtimes = reverted;
      this.emit(this.runtimesListeners);
      for (const id of changed) {
        const set = this.accountRuntimeListeners.get(id);
        if (set) this.emit(set);
      }
    };
  }

  replaceLogs(entries: LogEntry[]) {
    this.logs =
      entries.length > MAX_LOG_ENTRIES
        ? entries.slice(entries.length - MAX_LOG_ENTRIES)
        : entries;
    this.emit(this.logsListeners);
    this.recomputeErrorCount();
  }

  appendLogs(batch: LogEntry[]) {
    if (batch.length === 0) return;
    const merged = this.logs.concat(batch);
    this.logs =
      merged.length > MAX_LOG_ENTRIES
        ? merged.slice(merged.length - MAX_LOG_ENTRIES)
        : merged;
    this.emit(this.logsListeners);
    this.recomputeErrorCount();
  }
}

export const appStore = new AppStore();

export function useCoreState(): CoreSnapshot {
  return useSyncExternalStore(appStore.subscribeCore, appStore.getCore);
}

export function useAllRuntimes(): Record<string, AccountRuntimeSnapshot> {
  return useSyncExternalStore(appStore.subscribeRuntimes, appStore.getRuntimes);
}

export function useAccountRuntime(accountId: string): AccountRuntimeSnapshot {
  return useSyncExternalStore(
    (cb) => appStore.subscribeAccountRuntime(accountId, cb),
    () => appStore.getAccountRuntime(accountId)
  );
}

export function useLogs(): LogEntry[] {
  return useSyncExternalStore(appStore.subscribeLogs, appStore.getLogs);
}

export function useErrorLogCount(): number {
  return useSyncExternalStore(appStore.subscribeErrorLogCount, appStore.getErrorLogCount);
}
