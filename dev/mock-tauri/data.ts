// Mock data for browser-only (no Tauri) runs. Loose types on purpose:
// this file must not import from src/ and must typecheck standalone.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Any = any;

const NOW_SEC = Math.floor(Date.now() / 1000);

function hhmmss(offsetSec: number): string {
  const d = new Date((NOW_SEC - offsetSec) * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function isoAgo(days: number): string {
  return new Date((NOW_SEC - days * 86400) * 1000).toISOString();
}

// 1x1 transparent-ish avatar placeholder (SVG data URL) so avatars render offline.
function avatarSvg(bg: string, ch: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">` +
    `<rect width="96" height="96" fill="${bg}"/>` +
    `<text x="48" y="62" font-size="44" text-anchor="middle" fill="#fff" font-family="sans-serif">${ch}</text>` +
    `</svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

export const SHARED_TASK_IDS = [
  "4ERAwBhmEgU0",
  "4ERAwBhmEgU1",
  "4ERAwBhmEgU2",
  "4ERAwBhmEgU3",
  "8kQx2NbLwPe0",
  "8kQx2NbLwPe1",
  "8kQx2NbLwPe2",
  "8kQx2NbLwPe3",
];

export const config: Any = {
  sharedRoomIds: [23612045],
  sharedTaskIds: [...SHARED_TASK_IDS],
  defaultThreadCount: 60,
  reconnectDelaySeconds: 10,
  taskQueryIntervalSeconds: 120,
  staggerMs: 1000,
  notifyUrls: ["https://sctapi.ftqq.com/SCT000000TmockKEY.send"],
  notifyOnTaskComplete: true,
  notifyOnAuthExpired: true,
  autoClaimRewards: true,
  powerAction: "none",
  powerActionDelaySeconds: 60,
  minimizeToTray: true,
  theme: "system",
  developerMode: false,
  verboseLogs: false,
  autoCheckUpdates: true,
};

function account(
  id: string,
  label: string,
  uid: number,
  uname: string,
  opts: Partial<Any> & { avatar?: string | null; level?: number; vip?: number }
): Any {
  const { avatar, level, vip, ...rest } = opts;
  return {
    id,
    label,
    notes: "",
    enabled: true,
    useGlobalConfig: true,
    roomIds: [],
    taskIds: [],
    threadCount: 60,
    autoClaimOverride: null,
    profile: {
      uid,
      uname,
      face: `https://i0.hdslb.com/bfs/face/mock_${uid}.jpg`,
      avatarDataUrl: avatar === undefined ? null : avatar,
      level: level ?? 5,
      vipStatus: vip ?? 0,
    },
    authStatus: "valid",
    hasCookie: true,
    cookieSavedAt: isoAgo(3),
    createdAt: isoAgo(30),
    ...rest,
  };
}

export const accounts: Any[] = [
  account("acc_main_01", "主号", 352718964, "星海拾光", {
    avatar: avatarSvg("#fb7299", "星"),
    level: 6,
    vip: 1,
    notes: "主力挂机账号",
  }),
  account("acc_alt_02", "小号A", 1849203317, "夜雨听风_", {
    avatar: null,
    level: 4,
    useGlobalConfig: false,
    roomIds: [23612045, 21452505],
    taskIds: SHARED_TASK_IDS.slice(0, 4),
    threadCount: 30,
    autoClaimOverride: true,
  }),
  account("acc_alt_03", "小号B", 702846135, "摸鱼的猫猫头", {
    avatar: avatarSvg("#6c8cff", "猫"),
    level: 3,
    authStatus: "expired",
    cookieSavedAt: isoAgo(41),
    createdAt: isoAgo(60),
  }),
];

// ---- tasks -----------------------------------------------------------------

function cp(
  sid: string,
  limit: number,
  cur: number,
  award: string,
  claimed: boolean
): Any {
  const done = cur >= limit;
  return {
    sid,
    alias: `观看${limit}分钟`,
    status: claimed ? 6 : done ? 3 : 2,
    curValue: Math.min(cur, limit),
    limitValue: limit,
    awardName: award,
    awardCount: 1,
    isCompleted: done,
    isClaimed: claimed,
  };
}

function task(
  taskId: string,
  taskName: string,
  cur: number,
  checkPoints: Any[],
  extra: Partial<Any> = {}
): Any {
  const limit = checkPoints.length
    ? Math.max(...checkPoints.map((c) => c.limitValue))
    : (extra.limitValue as number) ?? 60;
  const isCompleted = checkPoints.length
    ? checkPoints.every((c) => c.isCompleted)
    : cur >= limit;
  const isClaimed = checkPoints.length
    ? checkPoints.every((c) => c.isClaimed)
    : !!extra.isClaimed;
  return {
    taskId,
    taskName,
    status: isClaimed ? 6 : isCompleted ? 3 : 2,
    curValue: Math.min(cur, limit),
    limitValue: limit,
    checkPoints,
    isCompleted,
    isClaimed,
    taskType: 1,
    statisticType: 1,
    periodType: 1,
    awardType: 1,
    ...extra,
  };
}

function mainTasks(): Any[] {
  return [
    task("4ERAwBhmEgU0", "【原神】直播观看 · 每日任务", 87, [
      cp("cp01", 15, 87, "原石×20", true),
      cp("cp02", 30, 87, "摩拉×20000", true),
      cp("cp03", 60, 87, "大英雄的经验×5", false),
      cp("cp04", 120, 87, "原石×60", false),
    ]),
    task("4ERAwBhmEgU1", "【原神】累计观看 · 周任务", 87, [
      cp("cp11", 60, 87, "精锻用魔矿×10", true),
      cp("cp12", 180, 87, "原石×100", false),
      cp("cp13", 300, 87, "纠缠之缘×1", false),
    ]),
    task("4ERAwBhmEgU2", "【崩坏：星穹铁道】观看直播 30 分钟", 87, [
      cp("cp21", 30, 87, "星琼×30", false),
    ]),
    task("4ERAwBhmEgU3", "【崩坏：星穹铁道】观看直播 90 分钟", 87, [
      cp("cp31", 90, 87, "星轨专票×1", false),
    ]),
    task("8kQx2NbLwPe0", "【绝区零】新人专属掉宝", 87, [
      cp("cp41", 10, 87, "菲林×40", true),
      cp("cp42", 20, 87, "丁尼×10000", true),
    ]),
    task("8kQx2NbLwPe1", "【绝区零】观看 120 分钟", 87, [
      cp("cp51", 120, 87, "加密母带×1", false),
    ]),
  ];
}

function altTasks(): Any[] {
  return [
    task("4ERAwBhmEgU0", "【原神】直播观看 · 每日任务", 42, [
      cp("cp01", 15, 42, "原石×20", true),
      cp("cp02", 30, 42, "摩拉×20000", false),
      cp("cp03", 60, 42, "大英雄的经验×5", false),
      cp("cp04", 120, 42, "原石×60", false),
    ]),
    task("4ERAwBhmEgU1", "【原神】累计观看 · 周任务", 42, [
      cp("cp11", 60, 42, "精锻用魔矿×10", false),
      cp("cp12", 180, 42, "原石×100", false),
      cp("cp13", 300, 42, "纠缠之缘×1", false),
    ]),
    task("4ERAwBhmEgU2", "【崩坏：星穹铁道】观看直播 30 分钟", 42, [
      cp("cp21", 30, 42, "星琼×30", true),
    ]),
    task("4ERAwBhmEgU3", "【崩坏：星穹铁道】观看直播 90 分钟", 42, [
      cp("cp31", 90, 42, "星轨专票×1", false),
    ]),
  ];
}

function history(points: number, stepSec: number): Any[] {
  const out: Any[] = [];
  let gained = 0;
  for (let i = 0; i < points; i++) {
    const t = NOW_SEC - (points - 1 - i) * stepSec;
    // speed ramps up to ~9.6x with some wobble, one dip mid-way
    const ramp = Math.min(1, (i + 1) / 6);
    const wobble = Math.sin(i * 0.9) * 0.6 + (i === 18 || i === 19 ? -3.5 : 0);
    const speed = Math.max(0, Math.round((9.6 * ramp + wobble) * 10) / 10);
    gained += Math.round(speed * stepSec);
    out.push({
      timestamp: t,
      gainedSecs: gained,
      speedMultiplier: speed,
      taskMaxCur: Math.round((45 + gained / 60) * 10) / 10,
    });
  }
  return out;
}

const mainHistory = history(36, 15);
const mainGained = mainHistory[mainHistory.length - 1].gainedSecs;

export const runtimes: Record<string, Any> = {
  acc_main_01: {
    accountId: "acc_main_01",
    status: "running",
    errorMessage: null,
    startedAt: NOW_SEC - 36 * 15 - 20,
    targetSessions: 60,
    activeSessions: 60,
    totalHeartbeatsOk: 2148,
    totalHeartbeatsErr: 7,
    avgLatencyMs: 132,
    totalWatchGainedSecs: mainGained,
    avgSpeedMultiplier: 9.4,
    zeroGrowthWarning: false,
    rooms: [
      {
        roomId: 23612045,
        title: "【原神】5.3 新版本深渊满星 · 掉宝进行中",
        uname: "米哈游官方直播间",
        liveStatus: 1,
        targetSessions: 60,
        activeSessions: 60,
        heartbeatsOk: 2148,
        heartbeatsErr: 7,
        watchBaselineSecs: 2700,
        watchCurrentSecs: 2700 + mainGained,
        watchGainedSecs: mainGained,
        speedMultiplier: 9.4,
        lastHeartbeatAt: hhmmss(3),
      },
    ],
    tasks: mainTasks(),
    lastTaskSyncAt: hhmmss(48),
    history: mainHistory,
  },
  acc_alt_02: {
    accountId: "acc_alt_02",
    status: "idle",
    errorMessage: null,
    startedAt: null,
    targetSessions: 30,
    activeSessions: 0,
    totalHeartbeatsOk: 0,
    totalHeartbeatsErr: 0,
    avgLatencyMs: 0,
    totalWatchGainedSecs: 0,
    avgSpeedMultiplier: 0,
    zeroGrowthWarning: false,
    rooms: [],
    tasks: altTasks(),
    lastTaskSyncAt: hhmmss(1260),
    history: [],
  },
  acc_alt_03: {
    accountId: "acc_alt_03",
    status: "idle",
    errorMessage: null,
    startedAt: null,
    targetSessions: 60,
    activeSessions: 0,
    totalHeartbeatsOk: 0,
    totalHeartbeatsErr: 0,
    avgLatencyMs: 0,
    totalWatchGainedSecs: 0,
    avgSpeedMultiplier: 0,
    zeroGrowthWarning: false,
    rooms: [],
    tasks: [],
    lastTaskSyncAt: null,
    history: [],
  },
};

// ---- logs ------------------------------------------------------------------

const LOG_TEMPLATES: Array<[string, string | null, string]> = [
  ["info", null, "BiliDropsHelper v1.2.0 启动完成"],
  ["info", null, "已加载 3 个账号，共享直播间 1 个，共享任务 8 个"],
  ["info", "acc_main_01", "Cookie 校验通过：星海拾光 (UID 352718964)"],
  ["info", "acc_alt_02", "Cookie 校验通过：夜雨听风_ (UID 1849203317)"],
  ["warn", "acc_alt_03", "Cookie 已失效 (code -101)，请重新扫码登录"],
  ["info", "acc_main_01", "开始挂机：目标直播间 [23612045]，线程数 60"],
  ["info", "acc_main_01", "直播间 23612045 已开播：【原神】5.3 新版本深渊满星 · 掉宝进行中"],
  ["info", "acc_main_01", "正在建立心跳会话 (错峰 300ms)…"],
  ["info", "acc_main_01", "60/60 个会话已建立"],
  ["info", "acc_main_01", "任务进度同步完成：6 个任务，14 个里程碑"],
  ["info", "acc_main_01", "心跳正常：+150s 观看时长，倍速 ×8.7"],
  ["warn", "acc_main_01", "会话 #17 心跳超时，10 秒后重连"],
  ["info", "acc_main_01", "会话 #17 重连成功"],
  ["info", "acc_main_01", "心跳正常：+142s 观看时长，倍速 ×9.5"],
  ["info", "acc_main_01", "里程碑达成：【原神】直播观看 · 每日任务 · 观看60分钟（可领取：大英雄的经验×5）"],
  ["info", "acc_main_01", "任务进度同步完成：6 个任务，14 个里程碑"],
  ["warn", "acc_main_01", "会话 #42 返回 code 1012001 (请求过于频繁)，已退避"],
  ["info", "acc_main_01", "心跳正常：+139s 观看时长，倍速 ×9.3"],
  ["error", "acc_main_01", "会话 #42 重连失败：connection reset by peer"],
  ["info", "acc_main_01", "会话 #42 第 2 次重连成功"],
  ["info", "acc_main_01", "里程碑达成：【崩坏：星穹铁道】观看直播 30 分钟（可领取：星琼×30）"],
  ["info", null, "已推送通知：任务里程碑达成 (1 个渠道)"],
  ["info", "acc_main_01", "心跳正常：+146s 观看时长，倍速 ×9.7"],
  ["warn", "acc_main_01", "倍速短暂下降至 ×6.1，可能存在风控，继续观察"],
  ["info", "acc_main_01", "心跳正常：+151s 观看时长，倍速 ×10.1"],
  ["info", "acc_alt_02", "任务进度同步完成：4 个任务，9 个里程碑"],
  ["info", "acc_main_01", "任务进度同步完成：6 个任务，14 个里程碑"],
  ["error", "acc_alt_03", "领取奖励失败：账号未登录 (code -101)"],
  ["info", "acc_main_01", "心跳正常：+144s 观看时长，倍速 ×9.4"],
  ["warn", null, "检查更新超时，将在下次启动时重试"],
  ["info", "acc_main_01", "心跳正常：+148s 观看时长，倍速 ×9.6"],
  ["info", "acc_main_01", "里程碑达成：【原神】累计观看 · 周任务 · 观看60分钟"],
  ["info", "acc_main_01", "自动领取已关闭，跳过领取"],
  ["info", "acc_main_01", "心跳正常：+141s 观看时长，倍速 ×9.2"],
  ["warn", "acc_main_01", "会话 #8 心跳延迟 1840ms"],
  ["info", "acc_main_01", "心跳正常：+152s 观看时长，倍速 ×9.8"],
  ["info", "acc_main_01", "任务进度同步完成：6 个任务，14 个里程碑"],
  ["error", "acc_main_01", "查询任务 8kQx2NbLwPe2 失败：任务不存在或已下线 (code 75255)"],
  ["info", "acc_main_01", "心跳正常：+147s 观看时长，倍速 ×9.5"],
  ["info", "acc_main_01", "心跳正常：+149s 观看时长，倍速 ×9.4"],
  ["info", "acc_main_01", "当前累计获得观看时长 1 小时 21 分钟"],
];

const LABELS: Record<string, string> = {
  acc_main_01: "主号",
  acc_alt_02: "小号A",
  acc_alt_03: "小号B",
};

export const logs: Any[] = LOG_TEMPLATES.map(([level, accountId, message], i) => ({
  id: i + 1,
  timestamp: hhmmss((LOG_TEMPLATES.length - i) * 17),
  level,
  accountId,
  accountLabel: accountId ? LABELS[accountId] : null,
  message,
}));

export const appVersion = "1.2.0";
