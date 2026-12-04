import React, { useEffect, useId, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Gift,
  Loader2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type { TaskProgress, WatchHistoryPoint } from "../types";
import {
  buildVisualTaskGroups,
  calcPercent,
  estimateEta,
  formatDurationZh,
  formatMinutesCompact,
  type VisualTaskGroup,
} from "../utils/format";

interface ProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  percent,
  size = 68,
  strokeWidth = 6,
  label,
  sublabel,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const gradId = `ring-grad-${useId().replace(/:/g, "")}`;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop
              offset="0%"
              stopColor={clamped >= 100 ? "#10b981" : "#fb7299"}
            />
            <stop
              offset="100%"
              stopColor={clamped >= 100 ? "#34d399" : "#00aeec"}
            />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          style={{ color: "var(--track)" }}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
        <span
          className={`font-bold tabular-nums ${
            size >= 76 ? "text-base" : size >= 52 ? "text-xs" : "text-[11px]"
          } ${
            clamped >= 100
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-ink"
          }`}
        >
          {label ?? `${clamped}%`}
        </span>
        {sublabel && (
          <span className="mt-0.5 text-[10px] text-muted">{sublabel}</span>
        )}
      </div>
    </div>
  );
};

interface WatchSparklineProps {
  history: WatchHistoryPoint[];
  height?: number;
  compact?: boolean;
}

export const WatchSparkline: React.FC<WatchSparklineProps> = ({
  history,
  height = 96,
  compact = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradId = `spark-grad-${useId().replace(/:/g, "")}`;
  // Measure the real rendered width so the chart fills its container instead of
  // being letter-boxed inside a fixed viewBox.
  const [hostEl, setHostEl] = useState<HTMLDivElement | null>(null);
  const [measured, setMeasured] = useState(0);

  useEffect(() => {
    if (!hostEl) return;
    const update = () => setMeasured(Math.round(hostEl.clientWidth));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(hostEl);
    return () => ro.disconnect();
  }, [hostEl]);

  const width = measured > 0 ? measured : compact ? 220 : 440;
  const padX = compact ? 4 : 10;
  const padY = compact ? 6 : 12;

  const { linePath, areaPath, points } = useMemo(() => {
    if (history.length < 2) {
      return { linePath: "", areaPath: "", points: [] };
    }
    const maxGained = Math.max(0, ...history.map((h) => h.gainedSecs));
    const useGained = maxGained > 0;
    const denom = useGained
      ? maxGained
      : Math.max(1, ...history.map((h) => h.speedMultiplier * 10));

    const pts = history.map((h, i) => {
      const x = padX + (i / (history.length - 1)) * (width - padX * 2);
      const val = useGained ? h.gainedSecs : h.speedMultiplier * 10;
      const y = height - padY - (val / denom) * (height - padY * 2);
      return { x, y, item: h };
    });

    const line = pts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${(
      height - padY
    ).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

    return { linePath: line, areaPath: area, points: pts };
  }, [history, height, width, padX, padY]);

  if (history.length < 2) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-soft surface-subtle text-xs text-muted"
        style={{ height }}
      >
        <TrendingUp className="mr-1.5 h-4 w-4 opacity-60" />
        等待采集实时时长趋势...
      </div>
    );
  }

  const activePoint =
    hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div ref={setHostEl} className="relative select-none">
      {!compact && activePoint && (
        <div className="mb-1.5 flex items-center justify-between text-sm text-muted">
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            累计有效增量:{" "}
            <strong className="text-ink tabular-nums">
              {formatDurationZh(activePoint.item.gainedSecs)}
            </strong>
          </span>
          <span className="font-semibold tabular-nums text-pink-600 dark:text-pink-400">
            实时速率 {activePoint.item.speedMultiplier.toFixed(1)}x
          </span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00aeec" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#fb7299" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke="#00aeec"
          strokeWidth={compact ? 2 : 2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {!compact &&
          points.map((pt, i) => (
            <circle
              key={i}
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === i ? 4.8 : 0}
              fill="#fb7299"
              stroke="var(--ring-surface)"
              strokeWidth={2}
            />
          ))}
        {!compact &&
          points.map((pt, i) => (
            <rect
              key={`hit-${i}`}
              x={pt.x - width / points.length / 2}
              y={0}
              width={Math.max(8, width / points.length)}
              height={height}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
          ))}
      </svg>
    </div>
  );
};

interface TaskBoardProps {
  tasks: TaskProgress[];
  speedMultiplier: number;
  claimingIds: ReadonlySet<string>;
  accountClaiming?: boolean;
  onClaimTask: (taskIds: string[]) => void;
}

export const TaskMilestoneBoard: React.FC<TaskBoardProps> = ({
  tasks,
  speedMultiplier,
  claimingIds,
  accountClaiming = false,
  onClaimTask,
}) => {
  const visualGroups = useMemo(() => buildVisualTaskGroups(tasks), [tasks]);
  // Drop task milestone grids are collapsed by default for a clean scannable view!
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const allExpanded =
    visualGroups.length > 0 && expandedKeys.size === visualGroups.length;

  const toggleKey = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedKeys(new Set());
    } else {
      setExpandedKeys(new Set(visualGroups.map((g) => g.key)));
    }
  };

  if (visualGroups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-soft surface-subtle px-6 py-10 text-center">
        <Gift className="mb-2.5 h-9 w-9 text-muted opacity-60" />
        <p className="text-base font-semibold text-ink">暂无掉宝任务进度</p>
        <p className="mt-1 max-w-md text-sm text-muted">
          点击「发现任务」拉取直播间掉宝活动，或在挂机主页直接填入任务 ID。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={toggleAll}
          className="text-xs font-semibold text-muted transition hover:text-ink cursor-pointer"
        >
          {allExpanded ? "全部收起里程碑" : "全部展开里程碑"}
        </button>
      </div>
      {visualGroups.map((group) => (
        <TaskGroupCard
          key={group.key}
          group={group}
          expanded={expandedKeys.has(group.key)}
          onToggle={() => toggleKey(group.key)}
          speedMultiplier={speedMultiplier}
          claimingIds={claimingIds}
          accountClaiming={accountClaiming}
          onClaimTask={onClaimTask}
        />
      ))}
    </div>
  );
};

const TaskGroupCard: React.FC<{
  group: VisualTaskGroup;
  expanded: boolean;
  onToggle: () => void;
  speedMultiplier: number;
  claimingIds: ReadonlySet<string>;
  accountClaiming: boolean;
  onClaimTask: (taskIds: string[]) => void;
}> = ({
  group,
  expanded,
  onToggle,
  speedMultiplier,
  claimingIds,
  accountClaiming,
  onClaimTask,
}) => {
  const overallPct = calcPercent(group.curValue, group.maxLimit);
  const allClaimed = group.milestones.every((m) => m.isClaimed);
  const allCompleted = group.milestones.every((m) => m.isCompleted);
  const claimableMilestones = group.milestones.filter(
    (m) => m.isCompleted && !m.isClaimed
  );
  const groupClaiming =
    accountClaiming || claimableMilestones.some((m) => claimingIds.has(m.id));
  const remaining = Math.max(0, group.maxLimit - group.curValue);
  const eta = !allCompleted ? estimateEta(remaining, speedMultiplier) : null;

  return (
    <div className="card p-4">
      {/* Clickable Summary Header */}
      <div
        onClick={onToggle}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className="flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none rounded-lg"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="text-muted">
            {expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="truncate text-base font-bold text-ink">
                {group.title}
              </h4>
              {allClaimed ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" /> 全部已领取
                </span>
              ) : claimableMilestones.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" /> {claimableMilestones.length} 个可领
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2.5 py-0.5 text-xs font-semibold text-sky-600 dark:text-sky-300">
                  {overallPct}%
                </span>
              )}
              <span className="text-xs text-muted tabular-nums">
                {formatMinutesCompact(group.curValue)} /{" "}
                {formatMinutesCompact(group.maxLimit)} · {group.milestones.length} 档
              </span>
              {eta && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 tabular-nums">
                  <Clock className="h-3.5 w-3.5" />
                  约 {eta}
                </span>
              )}
            </div>
          </div>
        </div>

        {claimableMilestones.length > 0 && (
          <button
            type="button"
            disabled={groupClaiming}
            onClick={(e) => {
              e.stopPropagation();
              onClaimTask(claimableMilestones.map((m) => m.id));
            }}
            className="btn btn-reward btn-sm"
          >
            {groupClaiming ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                领取中...
              </>
            ) : (
              <>
                <Gift className="h-3.5 w-3.5" />
                领取 ({claimableMilestones.length})
              </>
            )}
          </button>
        )}
      </div>

      {/* Unified Progress Track (always visible even when collapsed!) */}
      <div className="mt-3 pl-6">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-track">
          <div
            className={`h-full rounded-full transition-all duration-700 ease-out ${
              allClaimed
                ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                : "bg-gradient-to-r from-[#fb7299] via-pink-400 to-[#00aeec]"
            }`}
            style={{ width: `${overallPct}%` }}
          />
        </div>
      </div>

      {/* Collapsible Milestone Nodes */}
      {expanded && (
        <div className="mt-4 grid grid-cols-1 gap-2.5 pl-6 sm:grid-cols-2 lg:grid-cols-3">
          {group.milestones.map((m) => {
            const pct = m.isCompleted
              ? 100
              : calcPercent(m.curValue, m.limitValue);
            const isClaiming = claimingIds.has(m.id);
            const canClaim = m.isCompleted && !m.isClaimed;
            return (
              <div
                key={m.id}
                className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                  m.isClaimed
                    ? "border-emerald-500/30 bg-emerald-500/[0.06]"
                    : canClaim
                    ? "border-amber-500/45 bg-amber-500/[0.08]"
                    : "border-soft surface-subtle"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          m.isClaimed
                            ? "bg-emerald-500"
                            : canClaim
                            ? "bg-amber-500"
                            : "bg-sky-500"
                        }`}
                      />
                      <span className="truncate text-sm font-semibold text-ink">
                        {m.label}
                      </span>
                    </div>
                    {m.awardName && (
                      <p className="mt-1 truncate pl-4 text-xs text-muted">
                        {m.awardName}
                        {m.awardCount > 0
                          ? ` ×${formatMinutesCompact(m.awardCount)}`
                          : ""}
                      </p>
                    )}
                  </div>

                  {m.isClaimed ? (
                    <span className="shrink-0 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                      已领取
                    </span>
                  ) : canClaim ? (
                    <button
                      type="button"
                      disabled={isClaiming || accountClaiming}
                      onClick={() => onClaimTask([m.id])}
                      className="btn btn-reward btn-sm !h-7 shrink-0"
                    >
                      {isClaiming || accountClaiming ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          领取中
                        </>
                      ) : (
                        <>
                          <Gift className="h-3.5 w-3.5" />
                          领取
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">
                      {pct}%
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-track">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        m.isClaimed
                          ? "bg-emerald-500"
                          : canClaim
                          ? "bg-amber-500"
                          : "bg-sky-500"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium tabular-nums text-muted">
                    {formatMinutesCompact(m.curValue)}/
                    {formatMinutesCompact(m.limitValue)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
