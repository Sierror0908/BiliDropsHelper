import { useCallback, useEffect, useRef } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { api, events } from "../api";
import {
  appStore,
  DEFAULT_CONFIG,
  MAX_LOG_ENTRIES,
  useCoreState,
  type CoreSnapshot,
} from "../store/appStore";
import type {
  AccountRuntimeSnapshot,
  AccountSummary,
  GlobalConfig,
  LogEntry,
  PowerCountdownState,
} from "../types";

export { DEFAULT_CONFIG, MAX_LOG_ENTRIES };

/** Max UI refresh rate for high-frequency backend events (heartbeats, logs). */
const FLUSH_INTERVAL_MS = 250;

export interface AppCoreController extends CoreSnapshot {
  configRef: React.MutableRefObject<GlobalConfig>;
  accountsRef: React.MutableRefObject<AccountSummary[]>;
  setConfig: (cfg: GlobalConfig) => void;
  clearLogsLocal: () => void;
}

/**
 * Wires Tauri backend events into `appStore` with 250ms coalescing and returns
 * only the low-frequency core state (`config`, `accounts`, `booted`, `powerCountdown`).
 *
 * High-frequency telemetry (`runtimes`) and streaming `logs` are read via
 * `useAccountRuntime`, `useAllRuntimes`, `useLogs`, and `useErrorLogCount` so
 * unrelated views never re-render during mining.
 */
export function useAppData(onError: (msg: string) => void): AppCoreController {
  const core = useCoreState();

  const configRef = useRef<GlobalConfig>(core.config);
  configRef.current = core.config;
  const accountsRef = useRef<AccountSummary[]>(core.accounts);
  accountsRef.current = core.accounts;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const setConfig = useCallback((cfg: GlobalConfig) => {
    configRef.current = cfg;
    appStore.setConfig(cfg);
  }, []);

  const clearLogsLocal = useCallback(() => {
    appStore.replaceLogs([]);
  }, []);

  useEffect(() => {
    let disposed = false;
    let ready = false;
    let timer: number | null = null;
    const unlisteners: UnlistenFn[] = [];

    const pendingRuntimes = new Map<string, AccountRuntimeSnapshot>();
    let pendingLogs: LogEntry[] = [];
    let earlyLogsReplaced: LogEntry[] | null = null;
    let earlyAccounts: AccountSummary[] | null = null;
    let earlyConfig: GlobalConfig | null = null;
    let earlyPower: PowerCountdownState | null | undefined;

    const flush = () => {
      timer = null;
      if (disposed || !ready) return;
      if (pendingRuntimes.size > 0) {
        appStore.mergeRuntimes(pendingRuntimes);
        pendingRuntimes.clear();
      }
      if (pendingLogs.length > 0) {
        const batch = pendingLogs;
        pendingLogs = [];
        appStore.appendLogs(batch);
      }
    };

    const scheduleFlush = () => {
      if (ready && timer === null) {
        timer = window.setTimeout(flush, FLUSH_INTERVAL_MS);
      }
    };

    const register = async () => {
      const subs = await Promise.allSettled([
        events.onRuntimeUpdated((snap) => {
          const prevStatus = appStore.getAccountRuntime(snap.accountId).status;
          pendingRuntimes.set(snap.accountId, snap);
          if (ready && prevStatus !== snap.status) {
            // Flush lifecycle transitions immediately (0ms) so Start/Stop feels instant;
            // keep 250ms batching only for steady-state heartbeat telemetry.
            if (timer !== null) {
              window.clearTimeout(timer);
              timer = null;
            }
            flush();
          } else {
            scheduleFlush();
          }
        }),
        events.onAccountsUpdated((list) => {
          if (ready) appStore.setAccounts(list);
          else earlyAccounts = list;
        }),
        events.onConfigUpdated((cfg) => {
          if (ready) appStore.setConfig(cfg);
          else earlyConfig = cfg;
        }),
        events.onLogEntry((entry) => {
          pendingLogs.push(entry);
          if (pendingLogs.length > MAX_LOG_ENTRIES) {
            pendingLogs = pendingLogs.slice(-MAX_LOG_ENTRIES);
          }
          scheduleFlush();
        }),
        events.onLogsReplaced((entries) => {
          pendingLogs = [];
          if (ready) appStore.replaceLogs(entries);
          else earlyLogsReplaced = entries;
        }),
        events.onPowerCountdown((st) => {
          const next = st.active ? st : null;
          if (ready) appStore.setPowerCountdown(next);
          else earlyPower = next;
        }),
      ]);
      for (const s of subs) {
        if (s.status === "fulfilled") {
          if (disposed) s.value();
          else unlisteners.push(s.value);
        }
      }
    };

    (async () => {
      await register();
      if (disposed) return;
      pendingRuntimes.clear();
      earlyAccounts = null;
      earlyConfig = null;
      earlyLogsReplaced = null;
      earlyPower = undefined;
      try {
        const boot = await api.bootstrap();
        if (disposed) return;
        appStore.setCorePatch({
          booted: true,
          appVersion: boot.appVersion,
          config: earlyConfig ?? boot.config,
          accounts: earlyAccounts ?? boot.accounts,
          powerCountdown: earlyPower !== undefined ? earlyPower : boot.powerCountdown,
        });
        appStore.replaceRuntimes(boot.runtimes);
        const initialLogs = earlyLogsReplaced ?? boot.logs;
        const lastBootId = initialLogs.length ? initialLogs[initialLogs.length - 1].id : -1;
        pendingLogs = pendingLogs.filter((l) => l.id > lastBootId);
        appStore.replaceLogs(initialLogs);
      } catch (err) {
        onErrorRef.current(`初始化失败: ${err}`);
        if (!disposed) {
          appStore.setCorePatch({ booted: true });
        }
      } finally {
        if (!disposed) {
          ready = true;
          flush();
        }
      }
    })();

    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  return {
    ...core,
    configRef,
    accountsRef,
    setConfig,
    clearLogsLocal,
  };
}
