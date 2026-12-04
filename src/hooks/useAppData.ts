import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { api, events } from "../api";
import type {
  AccountRuntimeSnapshot,
  AccountSummary,
  GlobalConfig,
  LogEntry,
  PowerCountdownState,
} from "../types";

export const MAX_LOG_ENTRIES = 600;
/** Max UI refresh rate for high-frequency backend events (heartbeats, logs). */
const FLUSH_INTERVAL_MS = 250;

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
};

export interface AppData {
  booted: boolean;
  appVersion: string;
  config: GlobalConfig;
  accounts: AccountSummary[];
  runtimes: Record<string, AccountRuntimeSnapshot>;
  logs: LogEntry[];
  powerCountdown: PowerCountdownState | null;
  /** Always the latest config — use when building a full config to save. */
  configRef: React.MutableRefObject<GlobalConfig>;
  accountsRef: React.MutableRefObject<AccountSummary[]>;
  setConfig: (cfg: GlobalConfig) => void;
  setLogs: React.Dispatch<React.SetStateAction<LogEntry[]>>;
}

/**
 * Owns all backend-synchronised state.
 *
 * - Listeners are registered *before* bootstrap so nothing emitted in between is lost;
 *   early events are buffered and replayed on top of the bootstrap snapshot.
 * - `runtime-updated` and `log-entry` fire many times per second while mining
 *   (one per heartbeat), so they are coalesced and flushed at most every
 *   FLUSH_INTERVAL_MS instead of re-rendering the whole app per event.
 */
export function useAppData(
  onError: (msg: string) => void
): AppData {
  const [booted, setBooted] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [config, setConfigState] = useState<GlobalConfig>(DEFAULT_CONFIG);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [runtimes, setRuntimes] = useState<Record<string, AccountRuntimeSnapshot>>({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [powerCountdown, setPowerCountdown] = useState<PowerCountdownState | null>(null);

  const configRef = useRef<GlobalConfig>(DEFAULT_CONFIG);
  const accountsRef = useRef<AccountSummary[]>([]);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const setConfig = useCallback((cfg: GlobalConfig) => {
    configRef.current = cfg;
    setConfigState(cfg);
  }, []);

  const applyAccounts = useCallback((list: AccountSummary[]) => {
    accountsRef.current = list;
    setAccounts(list);
  }, []);

  useEffect(() => {
    let disposed = false;
    let ready = false;
    let timer: number | null = null;
    const unlisteners: UnlistenFn[] = [];

    const pendingRuntimes = new Map<string, AccountRuntimeSnapshot>();
    let pendingLogs: LogEntry[] = [];
    let earlyAccounts: AccountSummary[] | null = null;
    let earlyConfig: GlobalConfig | null = null;
    let earlyPower: PowerCountdownState | null | undefined;

    const flush = () => {
      timer = null;
      if (disposed || !ready) return;
      if (pendingRuntimes.size > 0) {
        const batch = Object.fromEntries(pendingRuntimes);
        pendingRuntimes.clear();
        setRuntimes((prev) => ({ ...prev, ...batch }));
      }
      if (pendingLogs.length > 0) {
        const batch = pendingLogs;
        pendingLogs = [];
        setLogs((prev) => {
          const merged = prev.concat(batch);
          return merged.length > MAX_LOG_ENTRIES
            ? merged.slice(merged.length - MAX_LOG_ENTRIES)
            : merged;
        });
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
          pendingRuntimes.set(snap.accountId, snap);
          scheduleFlush();
        }),
        events.onAccountsUpdated((list) => {
          if (ready) applyAccounts(list);
          else earlyAccounts = list;
        }),
        events.onConfigUpdated((cfg) => {
          if (ready) setConfig(cfg);
          else earlyConfig = cfg;
        }),
        events.onLogEntry((entry) => {
          pendingLogs.push(entry);
          if (pendingLogs.length > MAX_LOG_ENTRIES) {
            pendingLogs = pendingLogs.slice(-MAX_LOG_ENTRIES);
          }
          scheduleFlush();
        }),
        events.onPowerCountdown((st) => {
          const next = st.active ? st : null;
          if (ready) setPowerCountdown(next);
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
      // Anything received before the bootstrap request is older than its snapshot;
      // only events arriving while the request is in flight are replayed on top.
      pendingRuntimes.clear();
      earlyAccounts = null;
      earlyConfig = null;
      earlyPower = undefined;
      try {
        const boot = await api.bootstrap();
        if (disposed) return;
        setAppVersion(boot.appVersion);
        setConfig(earlyConfig ?? boot.config);
        applyAccounts(earlyAccounts ?? boot.accounts);
        setRuntimes(boot.runtimes);
        // Drop buffered log lines already contained in the bootstrap snapshot.
        const lastBootId = boot.logs.length ? boot.logs[boot.logs.length - 1].id : -1;
        pendingLogs = pendingLogs.filter((l) => l.id > lastBootId);
        setLogs(boot.logs);
        setPowerCountdown(earlyPower !== undefined ? earlyPower : boot.powerCountdown);
      } catch (err) {
        onErrorRef.current(`初始化失败: ${err}`);
      } finally {
        if (!disposed) {
          ready = true;
          setBooted(true);
          flush();
        }
      }
    })();

    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      unlisteners.forEach((fn) => fn());
    };
  }, [applyAccounts, setConfig]);

  return {
    booted,
    appVersion,
    config,
    accounts,
    runtimes,
    logs,
    powerCountdown,
    configRef,
    accountsRef,
    setConfig,
    setLogs,
  };
}
