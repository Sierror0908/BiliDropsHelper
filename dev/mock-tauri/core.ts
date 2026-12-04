// Mock for "@tauri-apps/api/core" (browser-only runs, MOCK_TAURI=1).
// Answers every command used in src/api.ts with static, realistic data.
/* eslint-disable @typescript-eslint/no-explicit-any */

import * as data from "./data";
import { mockEmit } from "./event";

type Any = any;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const state = {
  config: clone(data.config),
  accounts: clone(data.accounts) as Any[],
  runtimes: clone(data.runtimes) as Record<string, Any>,
  logs: clone(data.logs) as Any[],
};

function findAccount(id: string): Any {
  const a = state.accounts.find((x) => x.id === id);
  if (!a) throw `账号不存在：${id}`;
  return a;
}

function emitAccounts() {
  mockEmit("accounts-updated", clone(state.accounts));
}

function emitRuntime(id: string) {
  const rt = state.runtimes[id];
  if (rt) mockEmit("runtime-updated", clone(rt));
}

function setStatus(id: string, status: string) {
  const rt = state.runtimes[id];
  if (!rt) return;
  rt.status = status;
  if (status === "running") {
    rt.startedAt = rt.startedAt ?? Math.floor(Date.now() / 1000);
    rt.activeSessions = rt.targetSessions;
  } else if (status === "idle") {
    rt.activeSessions = 0;
  }
  emitRuntime(id);
}

const QR_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29" shape-rendering="crispEdges">` +
  `<rect width="29" height="29" fill="#fff"/>` +
  `<path fill="#000" d="M1 1h7v7H1zM2 2v5h5V2zM3 3h3v3H3zM21 1h7v7h-7zM22 2v5h5V2zM23 3h3v3h-3zM1 21h7v7H1zM2 22v5h5v-5zM3 23h3v3H3z` +
  `M10 1h1v2h-1zM12 2h2v1h-2zM10 5h3v1h-3zM15 4h1v3h-1zM17 1h2v2h-2zM9 9h2v2H9zM13 9h3v1h-3zM18 10h2v2h-2zM22 10h1v3h-1zM25 9h3v1h-3z` +
  `M1 10h2v1H1zM4 12h3v1H4zM10 12h1v4h-1zM12 13h4v1h-4zM17 14h1v3h-1zM20 15h3v1h-3zM25 13h2v2h-2zM2 15h2v2H2zM6 16h2v1H6z` +
  `M11 18h3v1h-3zM15 19h2v2h-2zM19 18h1v1h-1zM22 19h4v1h-4zM10 21h1v3h-1zM13 22h3v1h-3zM18 22h2v3h-2zM22 23h2v2h-2zM26 22h2v1h-2z` +
  `M11 26h4v1h-4zM16 25h1v3h-1zM20 26h3v1h-3zM25 26h3v2h-3z"/></svg>`;

const handlers: Record<string, (args: Any) => Any> = {
  bootstrap_state: () => ({
    appVersion: data.appVersion,
    config: clone(state.config),
    accounts: clone(state.accounts),
    runtimes: clone(state.runtimes),
    logs: clone(state.logs),
    powerCountdown: null,
  }),

  update_global_config: ({ config }) => {
    state.config = clone(config);
    return clone(state.config);
  },

  start_qr_login: () => ({
    sessionId: "qr_mock_" + Date.now().toString(36),
    url: "https://passport.bilibili.com/h5-app/passport/login/scan?qrcode_key=mock",
    svg: QR_SVG,
  }),
  poll_qr_login: () => ({ status: "unscanned", account: null, message: null }),
  cancel_qr_login: () => undefined,

  add_account_by_cookie: ({ label, targetAccountId }) => {
    if (targetAccountId) {
      const a = findAccount(targetAccountId);
      a.authStatus = "valid";
      a.hasCookie = true;
      a.cookieSavedAt = new Date().toISOString();
      emitAccounts();
      return clone(a);
    }
    const id = "acc_new_" + Date.now().toString(36);
    const acc = {
      ...clone(state.accounts[1]),
      id,
      label: label || "新账号",
      notes: "",
      useGlobalConfig: true,
      roomIds: [],
      taskIds: [],
      threadCount: state.config.defaultThreadCount,
      autoClaimOverride: null,
      profile: {
        uid: 498812306,
        uname: "新来的观众",
        face: "",
        avatarDataUrl: null,
        level: 2,
        vipStatus: 0,
      },
      authStatus: "valid",
      cookieSavedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    state.accounts.push(acc);
    state.runtimes[id] = { ...clone(state.runtimes.acc_alt_03), accountId: id };
    emitAccounts();
    return clone(acc);
  },

  update_account: ({ payload }) => {
    const a = findAccount(payload.id);
    for (const [k, v] of Object.entries(payload)) {
      if (k !== "id" && v !== undefined) a[k] = v;
    }
    emitAccounts();
    return clone(a);
  },

  remove_account: ({ accountId }) => {
    state.accounts = state.accounts.filter((a) => a.id !== accountId);
    delete state.runtimes[accountId];
    emitAccounts();
  },

  verify_account: ({ accountId }) => clone(findAccount(accountId)),
  verify_all_accounts: () => clone(state.accounts),

  import_legacy_config_file: () => clone(state.accounts[1]),

  parse_room_ids_cmd: ({ raw }) =>
    Array.from(
      new Set(
        String(raw ?? "")
          .split(/[^0-9]+/)
          .filter(Boolean)
          .map(Number)
          .filter((n) => n > 0)
      )
    ),
  parse_task_ids_cmd: ({ raw }) =>
    Array.from(
      new Set(
        String(raw ?? "")
          .split(/[\s,，;；]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ),

  discover_tasks: ({ roomId }) => [
    {
      label: `【原神】5.3 版本直播掉宝 (房间 ${roomId})`,
      taskIds: data.SHARED_TASK_IDS.slice(0, 4),
      active: true,
      previewNames: [
        "【原神】直播观看 · 每日任务",
        "【原神】累计观看 · 周任务",
        "【崩坏：星穹铁道】观看直播 30 分钟",
        "【崩坏：星穹铁道】观看直播 90 分钟",
      ],
    },
    {
      label: "【绝区零】1.4 版本直播掉宝",
      taskIds: data.SHARED_TASK_IDS.slice(4),
      active: true,
      previewNames: ["【绝区零】新人专属掉宝", "【绝区零】观看 120 分钟"],
    },
    {
      label: "【原神】5.2 版本直播掉宝（已结束）",
      taskIds: ["3pZcVt7uYa10", "3pZcVt7uYa11"],
      active: false,
      previewNames: ["【原神】5.2 直播观看 · 每日任务", "【原神】5.2 累计观看"],
    },
  ],

  refresh_account_tasks: ({ accountId }) => clone(state.runtimes[accountId]?.tasks ?? []),
  refresh_all_tasks: () =>
    Object.values(state.runtimes).reduce((n, rt) => n + (rt.tasks?.length ?? 0), 0),

  claim_account_rewards: ({ accountId, specificTaskIds }) => {
    const rt = state.runtimes[accountId];
    const acc = findAccount(accountId);
    if (acc.authStatus === "expired") {
      return [
        {
          accountId,
          taskId: "",
          taskName: "",
          rewardName: "",
          status: 0,
          message: "账号未登录",
          success: false,
          skipped: false,
          code: -101,
        },
      ];
    }
    const out: Any[] = [];
    for (const t of rt?.tasks ?? []) {
      if (specificTaskIds && !specificTaskIds.includes(t.taskId)) continue;
      for (const c of t.checkPoints) {
        if (c.isCompleted && !c.isClaimed) {
          c.isClaimed = true;
          c.status = 6;
          out.push({
            accountId,
            taskId: t.taskId,
            taskName: t.taskName,
            rewardName: c.awardName,
            status: 6,
            message: "领取成功",
            success: true,
            skipped: false,
            code: 0,
          });
        }
      }
      t.isClaimed = t.checkPoints.every((c: Any) => c.isClaimed);
    }
    emitRuntime(accountId);
    return out;
  },
  claim_all_accounts_rewards: () =>
    state.accounts.flatMap((a) =>
      a.authStatus === "expired" ? [] : handlers.claim_account_rewards({ accountId: a.id })
    ),

  start_account: ({ accountId }) => setStatus(accountId, "running"),
  stop_account: ({ accountId }) => setStatus(accountId, "idle"),
  start_all_accounts: () =>
    state.accounts.map((a) => {
      if (a.authStatus === "expired") return [a.id, "Cookie 已失效，请重新登录"];
      setStatus(a.id, "running");
      return [a.id, null];
    }),
  stop_all_accounts: () => {
    for (const a of state.accounts) setStatus(a.id, "idle");
  },

  test_notifications: ({ urls }) =>
    (urls as string[]).map((u, i) => [u, i === 0 ? null : "HTTP 401 Unauthorized"]),
  cancel_power_countdown: () => undefined,
  clear_logs: () => {
    state.logs = [];
  },
  clear_claimed_cache: () => undefined,
  get_vault_path: () =>
    "C:\\Users\\mock\\AppData\\Roaming\\com.bilidrops.helper\\vault.dat",
  check_for_updates: () => {
    const mockUpdate = new URLSearchParams(window.location.search).get("update");
    if (mockUpdate === "1" || mockUpdate === "modal") {
      return {
        currentVersion: "1.1.1",
        latestVersion: "1.2.0",
        hasUpdate: true,
        releaseName: "BiliDropsHelper v1.2.0",
        releaseNotes:
          "### 性能优化\n- 托盘隐藏时暂停高频 IPC 推送，后台静默零打扰\n- 心跳热路径无锁读配置、Cookie Header 缓存与异步落盘\n- 头像旁路缓存大幅瘦身 state.json；多账号 4 并发校验/刷新\n- 前端细粒度分片订阅 + 日志虚拟滚动\n\n### 界面重构\n- 全新 Calm Workbench 极简工作台（中性炭黑暗色 + 60-30-10 单色克制）\n- 48px 顶部活动栏 + 全宽分段里程碑账号行 + 右侧参数抽屉 + Ctrl+K 命令面板\n- 精简版 5 步聚光灯引导（每步一句话，直击重点）",
        releaseUrl: "https://github.com/Sierror0908/BiliDropsHelper/releases/tag/v1.2.0",
        downloadUrl:
          "https://github.com/Sierror0908/BiliDropsHelper/releases/download/v1.2.0/BiliDropsHelper-v1.2.0-win-x64.exe",
        domesticDownloadUrl: "https://wwbbj.lanzout.com/b0j1yeojc",
        domesticDownloadPassword: "1234",
        assetName: "BiliDropsHelper-v1.2.0-win-x64.exe",
        assetSizeBytes: 14_800_000,
        publishedAt: "2026-12-04T14:00:00Z",
      };
    }
    return {
      currentVersion: data.appVersion,
      latestVersion: data.appVersion,
      hasUpdate: false,
      releaseName: `v${data.appVersion}`,
      releaseNotes: "",
      releaseUrl: "https://github.com/Sierror0908/BiliDropsHelper/releases/latest",
      downloadUrl: null,
      domesticDownloadUrl: "https://wwbbj.lanzout.com/b0j1yeojc",
      domesticDownloadPassword: "1234",
      assetName: null,
      assetSizeBytes: null,
      publishedAt: null,
    };
  },
};

export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  await sleep(30);
  const h = handlers[cmd];
  if (!h) {
    console.warn(`[mock-tauri] unhandled invoke: ${cmd}`, args);
    throw `mock-tauri: 未实现的命令 ${cmd}`;
  }
  return h(args ?? {}) as T;
}

export function isTauri(): boolean {
  return false;
}

export function convertFileSrc(filePath: string, _protocol?: string): string {
  return filePath;
}
