import React, { useEffect, useId, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Gift, Loader2, TrendingUp } from "lucide-react";
import type { TaskProgress, WatchHistoryPoint } from "../types";
import {
  buildVisualTaskGroups,
  calcPercent,
  estimateEta,
  formatDurationZh,
  formatMinutesCompact,
  type VisualTaskGroup,
} from "../utils/format";
import { ProgressBar } from "./ui";

interface WatchSparklineProps {
  history: WatchHistoryPoint[];
  height?: number;
  lastSyncAt?: string | null;
}

/**
 * Instantaneous watch speed curve (`x`) with Y-axis mono ticks and hover crosshair.
 */
export const WatchSparkline: React.FC<WatchSparklineProps> = ({
  history,
  height = 122,
  lastSyncAt,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradId = `speed-grad-${useId().replace(/:/g, "")}`;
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

  const width = measured > 0 ? measured : 480;
  const padLeft = 36;
  const padRight = 8;
  const padY = 10;

  const { linePath, areaPath, points, maxSpeed } = useMemo(() => {
    if (history.length < 2) {
      return { linePath: "", areaPath: "", points: [], maxSpeed: 0 };
    }
    const peak = Math.max(1, ...history.map((h) => h.speedMultiplier));
    const ceilMax = Math.max(2, Math.ceil(peak / 2) * 2);
    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(20, height - padY * 2);

    const pts = history.map((h, i) => {
      const x = padLeft + (i / (history.length - 1)) * plotW;
      const y = height - padY - (h.speedMultiplier / ceilMax) * plotH;
      return { x, y, item: h };
    });

    const line = pts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${(
      height - padY
    ).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

    return { linePath: line, areaPath: area, points: pts, maxSpeed: ceilMax };
  }, [history, height, width]);

  if (history.length < 2) {
    return (
      <div
        className="flex items-center justify-center text-[13px] text-muted"
        style={{ height: height + 26 }}
      >
        <TrendingUp className="mr-2 h-4 w-4 opacity-60" />
        开始挂机后采集实时倍率波动
      </div>
    );
  }

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;
  const midSpeed = Math.round(maxSpeed / 2);

  return (
    <div ref={setHostEl} className="relative select-none">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="param-key flex items-center gap-1.5">
          <TrendingUp className="h-3.5 w-3.5 text-[#fb7299]" />
          倍率波动
        </span>
        <span className="font-mono text-[12px] tabular-nums text-muted">
          {hovered ? (
            <>
              <strong className="font-semibold text-ink">
                {hovered.item.speedMultiplier.toFixed(1)}x
              </strong>
              <span className="mx-1.5">·</span>
              累计 {formatDurationZh(hovered.item.gainedSecs)}
            </>
          ) : (
            <>
              峰值 {maxSpeed}x{lastSyncAt ? ` · 同步 ${lastSyncAt}` : ""}
            </>
          )}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb7299" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#fb7299" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[
          { y: padY, label: `${maxSpeed}x`, dashed: true },
          { y: height / 2, label: `${midSpeed}x`, dashed: true },
          { y: height - padY, label: "0", dashed: false },
        ].map((tick) => (
          <g key={tick.label}>
            <text
              x={padLeft - 7}
              y={tick.y + 3.5}
              textAnchor="end"
              fill="var(--text-muted)"
              fontSize="11"
              fontFamily="var(--font-mono)"
            >
              {tick.label}
            </text>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={width - padRight}
              y2={tick.y}
              stroke="var(--border-soft)"
              strokeDasharray={tick.dashed ? "3 3" : undefined}
            />
          </g>
        ))}

        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke="#fb7299"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {hovered && (
          <>
            <line
              x1={hovered.x}
              y1={padY}
              x2={hovered.x}
              y2={height - padY}
              stroke="var(--border-strong)"
              strokeDasharray="2 2"
            />
            <circle
              cx={hovered.x}
              cy={hovered.y}
              r={4}
              fill="#fb7299"
              stroke="var(--ring-surface)"
              strokeWidth={2}
            />
          </>
        )}

        {points.map((pt, i) => (
          <rect
            key={`hit-${i}`}
            x={pt.x - (width - padLeft) / points.length / 2}
            y={0}
            width={Math.max(8, (width - padLeft) / points.length)}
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
  expandedKeys: ReadonlySet<string>;
  onToggleKey: (key: string) => void;
}

const TASK_GRID_COLS =
  "@[620px]:grid @[620px]:grid-cols-[minmax(170px,1fr)_124px_88px_82px_92px]";

export const TaskMilestoneBoard: React.FC<TaskBoardProps> = ({
  tasks,
  speedMultiplier,
  claimingIds,
  accountClaiming = false,
  onClaimTask,
  expandedKeys,
  onToggleKey,
}) => {
  const visualGroups = useMemo(() => buildVisualTaskGroups(tasks), [tasks]);

  if (visualGroups.length === 0) {
    return (
      <div className="card py-14 text-center">
        <p className="text-[14px] font-semibold text-ink">暂无任务</p>
        <p className="mt-1 text-[13px] text-muted">点击上方「发现任务」拉取当前直播间的掉宝活动</p>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className={`table-head hidden items-center gap-4 px-4 py-2.5 ${TASK_GRID_COLS}`}>
        <span>任务名称</span>
        <span>进度</span>
        <span className="text-right">时长</span>
        <span className="text-right">剩余</span>
        <span className="text-right">状态</span>
      </div>

      <div className="divide-y divide-[var(--border-soft)]">
        {visualGroups.map((group) => (
          <TaskGroupRow
            key={group.key}
            group={group}
            expanded={expandedKeys.has(group.key)}
            onToggle={() => onToggleKey(group.key)}
            speedMultiplier={speedMultiplier}
            claimingIds={claimingIds}
            accountClaiming={accountClaiming}
            onClaimTask={onClaimTask}
          />
        ))}
      </div>
    </div>
  );
};

const TaskGroupRow: React.FC<{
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
  const allClaimed = group.milestones.every((m) => m.isClaimed);
  const allCompleted = group.milestones.every((m) => m.isCompleted);
  const overallPct = allCompleted ? 100 : calcPercent(group.curValue, group.maxLimit);
  const claimableMilestones = group.milestones.filter((m) => m.isCompleted && !m.isClaimed);
  const groupClaiming =
    accountClaiming || claimableMilestones.some((m) => claimingIds.has(m.id));
  const remaining = Math.max(0, group.maxLimit - group.curValue);
  const eta = !allCompleted ? estimateEta(remaining, speedMultiplier) : null;

  const barTone = allClaimed
    ? "success"
    : claimableMilestones.length > 0
    ? "warn"
    : "brand";

  return (
    <div className="transition-colors hover:bg-[var(--bg-hover)]/40">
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
        className={`grid grid-cols-2 items-center gap-x-4 gap-y-2 px-4 py-3 cursor-pointer select-none ${TASK_GRID_COLS}`}
      >
        {/* Col 1: Pure prose title */}
        <div className="col-span-2 flex min-w-0 items-center gap-2 @[620px]:col-span-1">
          <span className="shrink-0 text-muted">
            {expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </span>
          <span className="truncate text-[13.5px] font-medium text-ink">{group.title}</span>
        </div>

        {/* Col 2: Clear 6px progress bar */}
        <div className="col-span-2 @[620px]:col-span-1">
          <ProgressBar percent={overallPct} tone={barTone} height={6} />
        </div>

        {/* Col 3: Duration ratio (right-aligned mono) */}
        <div className="text-left font-mono text-[12.5px] tabular-nums text-sub @[620px]:text-right">
          {formatMinutesCompact(group.curValue)}/{formatMinutesCompact(group.maxLimit)}
          <span className="ml-0.5 text-[11px] text-muted">m</span>
        </div>

        {/* Col 4: ETA (right-aligned mono) */}
        <div className="hidden text-right font-mono text-[12.5px] tabular-nums text-muted @[620px]:block">
          {eta ?? "—"}
        </div>

        {/* Col 5: Status / Claim action (right-aligned uniform width) */}
        <div className="flex items-center justify-end">
          {claimableMilestones.length > 0 ? (
            <button
              type="button"
              disabled={groupClaiming}
              onClick={(e) => {
                e.stopPropagation();
                onClaimTask(claimableMilestones.map((m) => m.id));
              }}
              className="btn btn-reward btn-sm !h-7 !px-2.5"
            >
              {groupClaiming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Gift className="h-3.5 w-3.5" />
              )}
              {groupClaiming ? "领取" : `领 ${claimableMilestones.length}`}
            </button>
          ) : allClaimed ? (
            <span className="text-[12.5px] font-medium text-emerald-600 dark:text-emerald-400">
              已领完
            </span>
          ) : (
            <span className="font-mono text-[12.5px] tabular-nums text-sub">{overallPct}%</span>
          )}
        </div>
      </div>

      {/* Indented structured milestone sub-table */}
      {expanded && (
        <div className="surface-subtle border-t border-soft px-5 py-2.5 pl-10">
          <div className="divide-y divide-[var(--border-soft)]">
            {group.milestones.map((m) => {
              const pct = m.isCompleted ? 100 : calcPercent(m.curValue, m.limitValue);
              const isClaiming = claimingIds.has(m.id);
              const canClaim = m.isCompleted && !m.isClaimed;
              return (
                <div
                  key={m.id}
                  className="grid grid-cols-1 items-center gap-x-4 gap-y-1 py-2 text-[12.5px] @[540px]:grid-cols-[132px_1fr_88px_80px]"
                >
                  <span className="truncate font-medium text-ink">{m.label}</span>
                  <span className="truncate text-sub">
                    {m.awardName
                      ? `${m.awardName}${
                          m.awardCount > 0 ? ` ×${formatMinutesCompact(m.awardCount)}` : ""
                        }`
                      : "—"}
                  </span>
                  <span className="font-mono text-[12px] tabular-nums text-muted @[540px]:text-right">
                    {formatMinutesCompact(m.curValue)}/{formatMinutesCompact(m.limitValue)}m
                  </span>
                  <div className="flex items-center @[540px]:justify-end">
                    {m.isClaimed ? (
                      <span className="text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                        已领取
                      </span>
                    ) : canClaim ? (
                      <button
                        type="button"
                        disabled={isClaiming || accountClaiming}
                        onClick={() => onClaimTask([m.id])}
                        className="btn btn-reward btn-sm !h-7 !px-2.5"
                      >
                        {isClaiming || accountClaiming ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          "领取"
                        )}
                      </button>
                    ) : (
                      <span className="font-mono text-[12px] tabular-nums text-muted">
                        {pct}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
