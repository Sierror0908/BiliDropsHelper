import type { AccountRuntimeSnapshot, TaskCheckpointProgress, TaskProgress } from "../types";

export function formatDurationZh(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}小时${String(m).padStart(2, "0")}分${String(s).padStart(2, "0")}秒`;
  if (m > 0) return `${m}分${String(s).padStart(2, "0")}秒`;
  return `${s}秒`;
}

export function formatMinutesCompact(val: number): string {
  if (!Number.isFinite(val)) return "0";
  return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
}

export function calcPercent(cur: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((cur / limit) * 100)));
}

export function estimateEta(
  remainingMinutes: number,
  speedMultiplier: number
): string | null {
  if (remainingMinutes <= 0) return null;
  if (speedMultiplier <= 0.1) return null;
  const realSecs = (remainingMinutes * 60) / speedMultiplier;
  if (!Number.isFinite(realSecs) || realSecs > 86400 * 7) return null;
  return formatDurationZh(realSecs);
}

export interface TaskStatsSummary {
  totalMilestones: number;
  completedMilestones: number;
  claimedMilestones: number;
  claimableMilestones: number;
  overallPercent: number;
}

// Derived-data caches keyed by the (immutable) tasks array of a runtime snapshot.
// Snapshots are replaced wholesale on every backend update, so identity is a
// reliable cache key and unchanged accounts never recompute.
const statsCache = new WeakMap<TaskProgress[], TaskStatsSummary>();
const groupsCache = new WeakMap<TaskProgress[], VisualTaskGroup[]>();

export function computeTaskStats(tasks: TaskProgress[]): TaskStatsSummary {
  const cached = statsCache.get(tasks);
  if (cached) return cached;
  const result = computeTaskStatsUncached(tasks);
  statsCache.set(tasks, result);
  return result;
}

function computeTaskStatsUncached(tasks: TaskProgress[]): TaskStatsSummary {
  if (!tasks.length) {
    return {
      totalMilestones: 0,
      completedMilestones: 0,
      claimedMilestones: 0,
      claimableMilestones: 0,
      overallPercent: 0,
    };
  }

  let totalMilestones = 0;
  let completedMilestones = 0;
  let claimedMilestones = 0;
  let claimableMilestones = 0;
  let pctSum = 0;
  let pctCount = 0;

  for (const t of tasks) {
    if (t.checkPoints.length > 0) {
      for (const cp of t.checkPoints) {
        totalMilestones += 1;
        if (cp.isClaimed) claimedMilestones += 1;
        if (cp.isCompleted) {
          completedMilestones += 1;
          if (!cp.isClaimed) claimableMilestones += 1;
        }
      }
      const maxCp = t.checkPoints.reduce(
        (acc, cp) => (cp.limitValue > acc.limitValue ? cp : acc),
        t.checkPoints[0]
      );
      pctSum += maxCp.isCompleted ? 100 : calcPercent(maxCp.curValue, maxCp.limitValue);
      pctCount += 1;
    } else {
      totalMilestones += 1;
      if (t.isClaimed) claimedMilestones += 1;
      if (t.isCompleted) {
        completedMilestones += 1;
        if (!t.isClaimed) claimableMilestones += 1;
      }
      pctSum += t.isCompleted ? 100 : calcPercent(t.curValue, t.limitValue);
      pctCount += 1;
    }
  }

  return {
    totalMilestones,
    completedMilestones,
    claimedMilestones,
    claimableMilestones,
    overallPercent: pctCount > 0 ? Math.round(pctSum / pctCount) : 0,
  };
}

export interface VisualTaskGroup {
  key: string;
  title: string;
  curValue: number;
  maxLimit: number;
  milestones: {
    id: string;
    label: string;
    curValue: number;
    limitValue: number;
    awardName: string;
    awardCount: number;
    isCompleted: boolean;
    isClaimed: boolean;
  }[];
  rawTaskIds: string[];
}

const DURATION_PREFIX_RE = /^(.+?)(\d+)\s*分钟$/;

/**
 * Groups multi-checkpoint tasks OR flat same-prefix duration tasks (e.g. "观看直播30分钟", "观看直播60分钟")
 * into unified milestone timelines for clean visual progression (resolves #28).
 */
export function buildVisualTaskGroups(tasks: TaskProgress[]): VisualTaskGroup[] {
  const cached = groupsCache.get(tasks);
  if (cached) return cached;
  const result = buildVisualTaskGroupsUncached(tasks);
  groupsCache.set(tasks, result);
  return result;
}

function buildVisualTaskGroupsUncached(tasks: TaskProgress[]): VisualTaskGroup[] {
  const groups: VisualTaskGroup[] = [];
  const flatBuckets = new Map<string, TaskProgress[]>();
  const flatOrder: { kind: "bucket"; prefix: string }[] = [];
  const standalone: TaskProgress[] = [];

  for (const task of tasks) {
    if (task.checkPoints.length > 1 || hasDistinctCheckpoint(task)) {
      const sorted = [...task.checkPoints].sort((a, b) => a.limitValue - b.limitValue);
      const maxLimit = sorted.reduce((m, c) => Math.max(m, c.limitValue), task.limitValue);
      const curValue = sorted.reduce((m, c) => Math.max(m, c.curValue), task.curValue);
      groups.push({
        key: task.taskId,
        title: task.taskName,
        curValue,
        maxLimit,
        milestones: sorted.map((cp) => ({
          id: cp.sid || task.taskId,
          label: cp.alias || `${formatMinutesCompact(cp.limitValue)}分钟`,
          curValue: cp.curValue,
          limitValue: cp.limitValue,
          awardName: cp.awardName,
          awardCount: cp.awardCount,
          isCompleted: cp.isCompleted,
          isClaimed: cp.isClaimed,
        })),
        rawTaskIds: [task.taskId],
      });
      continue;
    }

    const match = DURATION_PREFIX_RE.exec(task.taskName.trim());
    if (match) {
      const prefix = match[1].trim();
      if (!flatBuckets.has(prefix)) {
        flatBuckets.set(prefix, []);
        flatOrder.push({ kind: "bucket", prefix });
      }
      flatBuckets.get(prefix)!.push(task);
    } else {
      standalone.push(task);
    }
  }

  for (const item of flatOrder) {
    const bucket = flatBuckets.get(item.prefix)!;
    const sorted = [...bucket].sort((a, b) => a.limitValue - b.limitValue);
    const maxLimit = sorted.reduce((m, t) => Math.max(m, t.limitValue), 0);
    const curValue = sorted.reduce((m, t) => Math.max(m, t.curValue), 0);
    groups.push({
      key: `group:${item.prefix}`,
      title: sorted.length > 1 ? item.prefix : sorted[0].taskName,
      curValue,
      maxLimit,
      milestones: sorted.map((t) => ({
        id: t.taskId,
        label: `${formatMinutesCompact(t.limitValue)}分钟`,
        curValue: t.curValue,
        limitValue: t.limitValue,
        awardName: t.checkPoints[0]?.awardName ?? "",
        awardCount: t.checkPoints[0]?.awardCount ?? 0,
        isCompleted: t.isCompleted,
        isClaimed: t.isClaimed,
      })),
      rawTaskIds: sorted.map((t) => t.taskId),
    });
  }

  for (const t of standalone) {
    const cp: TaskCheckpointProgress | undefined = t.checkPoints[0];
    groups.push({
      key: t.taskId,
      title: t.taskName,
      curValue: t.curValue,
      maxLimit: t.limitValue,
      milestones: [
        {
          id: cp?.sid || t.taskId,
          label: `${formatMinutesCompact(t.limitValue)}`,
          curValue: t.curValue,
          limitValue: t.limitValue,
          awardName: cp?.awardName ?? "",
          awardCount: cp?.awardCount ?? 0,
          isCompleted: t.isCompleted,
          isClaimed: t.isClaimed,
        },
      ],
      rawTaskIds: [t.taskId],
    });
  }

  return groups;
}

function hasDistinctCheckpoint(task: TaskProgress): boolean {
  if (task.checkPoints.length !== 1) return false;
  const cp = task.checkPoints[0];
  return (
    (Boolean(cp.alias) && cp.alias !== task.taskName) ||
    Math.abs(cp.limitValue - task.limitValue) > 0.001 ||
    Boolean(cp.awardName)
  );
}

const idleCache = new Map<string, AccountRuntimeSnapshot>();

/** Returns the runtime snapshot, or a *stable* idle placeholder (safe for memoization). */
export function getRuntimeOrIdle(
  runtimes: Record<string, AccountRuntimeSnapshot>,
  accountId: string
): AccountRuntimeSnapshot {
  const rt = runtimes[accountId];
  if (rt) return rt;
  let idle = idleCache.get(accountId);
  if (!idle) {
    idle = makeIdleRuntime(accountId);
    idleCache.set(accountId, idle);
  }
  return idle;
}

export function isRuntimeActive(rt: AccountRuntimeSnapshot): boolean {
  return rt.status === "running" || rt.status === "starting";
}

export type AccountStatusKey =
  | "running"
  | "starting"
  | "stopping"
  | "completed"
  | "error"
  | "expired"
  | "idle";

export interface AccountStatusInfo {
  key: AccountStatusKey;
  label: string;
}

/** Single source of truth for the human-readable account status shown across the UI. */
export function getAccountStatus(
  authStatus: string,
  rt: AccountRuntimeSnapshot
): AccountStatusInfo {
  if (authStatus === "expired") return { key: "expired", label: "登录失效" };
  switch (rt.status) {
    case "running":
      return { key: "running", label: "挂机中" };
    case "starting":
      return { key: "starting", label: "启动中" };
    case "stopping":
      return { key: "stopping", label: "停止中" };
    case "completed":
      return { key: "completed", label: "已完成" };
    case "error":
      return { key: "error", label: "出错" };
    default:
      return { key: "idle", label: "未运行" };
  }
}

/** Parses a numeric input value, falling back when empty / invalid, and clamping. */
export function clampNumber(
  raw: string | number,
  min: number,
  max: number,
  fallback: number
): number {
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || String(raw).trim() === "") return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function makeIdleRuntime(accountId: string): AccountRuntimeSnapshot {
  return (
    {
      accountId,
      status: "idle",
      errorMessage: null,
      startedAt: null,
      targetSessions: 0,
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
    }
  );
}
