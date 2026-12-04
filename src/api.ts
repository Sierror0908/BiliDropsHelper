import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  AccountRuntimeSnapshot,
  AccountSummary,
  AccountUpdatePayload,
  AppBootstrapState,
  GlobalConfig,
  LogEntry,
  MissionRewardClaimResult,
  PowerCountdownState,
  QrChallengeDto,
  QrPollDto,
  TaskGroupCandidate,
  TaskProgress,
  UpdateCheckResult,
} from "./types";

export const api = {
  bootstrap: () => invoke<AppBootstrapState>("bootstrap_state"),
  updateGlobalConfig: (config: GlobalConfig) =>
    invoke<GlobalConfig>("update_global_config", { config }),

  startQrLogin: (targetAccountId?: string | null) =>
    invoke<QrChallengeDto>("start_qr_login", {
      targetAccountId: targetAccountId ?? null,
    }),
  pollQrLogin: (sessionId: string) =>
    invoke<QrPollDto>("poll_qr_login", { sessionId }),
  cancelQrLogin: (sessionId: string) =>
    invoke<void>("cancel_qr_login", { sessionId }),

  addAccountByCookie: (
    cookie: string,
    label?: string | null,
    targetAccountId?: string | null
  ) =>
    invoke<AccountSummary>("add_account_by_cookie", {
      cookie,
      label: label ?? null,
      targetAccountId: targetAccountId ?? null,
    }),
  updateAccount: (payload: AccountUpdatePayload) =>
    invoke<AccountSummary>("update_account", { payload }),
  removeAccount: (accountId: string) =>
    invoke<void>("remove_account", { accountId }),
  verifyAccount: (accountId: string) =>
    invoke<AccountSummary>("verify_account", { accountId }),
  verifyAllAccounts: () => invoke<AccountSummary[]>("verify_all_accounts"),

  pickAndImportLegacyConfig: async (): Promise<AccountSummary | null> => {
    const selected = await open({
      multiple: false,
      title: "选择旧版 Bilibili Drops Miner 的 config.json",
      filters: [{ name: "JSON 配置文件", extensions: ["json"] }],
    });
    if (!selected || typeof selected !== "string") return null;
    return invoke<AccountSummary>("import_legacy_config_file", {
      path: selected,
    });
  },

  parseRoomIds: (raw: string) => invoke<number[]>("parse_room_ids_cmd", { raw }),
  parseTaskIds: (raw: string) => invoke<string[]>("parse_task_ids_cmd", { raw }),

  discoverTasks: (roomId: number, previewAccountId?: string | null) =>
    invoke<TaskGroupCandidate[]>("discover_tasks", {
      roomId,
      previewAccountId: previewAccountId ?? null,
    }),

  refreshAccountTasks: (accountId: string) =>
    invoke<TaskProgress[]>("refresh_account_tasks", { accountId }),
  refreshAllTasks: () => invoke<number>("refresh_all_tasks"),

  claimAccountRewards: (accountId: string, specificTaskIds?: string[] | null) =>
    invoke<MissionRewardClaimResult[]>("claim_account_rewards", {
      accountId,
      specificTaskIds: specificTaskIds ?? null,
    }),
  claimAllAccountsRewards: () =>
    invoke<MissionRewardClaimResult[]>("claim_all_accounts_rewards"),

  startAccount: (accountId: string) =>
    invoke<void>("start_account", { accountId }),
  stopAccount: (accountId: string) =>
    invoke<void>("stop_account", { accountId }),
  startAllAccounts: () =>
    invoke<[string, string | null][]>("start_all_accounts"),
  stopAllAccounts: () => invoke<void>("stop_all_accounts"),

  testNotifications: (urls: string[]) =>
    invoke<[string, string | null][]>("test_notifications", { urls }),
  cancelPowerCountdown: () => invoke<void>("cancel_power_countdown"),
  clearLogs: () => invoke<void>("clear_logs"),
  clearClaimedCache: () => invoke<void>("clear_claimed_cache"),
  getVaultPath: () => invoke<string>("get_vault_path"),
  checkForUpdates: () => invoke<UpdateCheckResult>("check_for_updates"),
  openExternalUrl: (url: string) => openUrl(url),
};

export const events = {
  onRuntimeUpdated: (cb: (snap: AccountRuntimeSnapshot) => void): Promise<UnlistenFn> =>
    listen<AccountRuntimeSnapshot>("runtime-updated", (e) => cb(e.payload)),
  onAccountsUpdated: (cb: (accounts: AccountSummary[]) => void): Promise<UnlistenFn> =>
    listen<AccountSummary[]>("accounts-updated", (e) => cb(e.payload)),
  onConfigUpdated: (cb: (config: GlobalConfig) => void): Promise<UnlistenFn> =>
    listen<GlobalConfig>("config-updated", (e) => cb(e.payload)),
  onLogEntry: (cb: (entry: LogEntry) => void): Promise<UnlistenFn> =>
    listen<LogEntry>("log-entry", (e) => cb(e.payload)),
  onLogsReplaced: (cb: (entries: LogEntry[]) => void): Promise<UnlistenFn> =>
    listen<LogEntry[]>("logs-replaced", (e) => cb(e.payload)),
  onPowerCountdown: (cb: (state: PowerCountdownState) => void): Promise<UnlistenFn> =>
    listen<PowerCountdownState>("power-countdown", (e) => cb(e.payload)),
};
