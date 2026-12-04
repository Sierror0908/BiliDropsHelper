import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import type { ActiveTab } from "./Sidebar";

export const ONBOARDING_DONE_KEY = "bdh_onboarding_v2_done";

type Placement = "bottom" | "top" | "right" | "left";

export interface TourStep {
  id: string;
  title: string;
  description: string;
  selector: string;
  tab: "overview" | "settings";
  preferredPlacement: Placement;
  padding?: number;
  radius?: number;
}

/**
 * Intentionally concise 5-step tour: one crisp sentence per step,
 * zero filler tip boxes, compact 276px popover with spotlight + curved SVG arrow.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: "add-account",
    title: "添加账号",
    description: "扫码或粘贴 Cookie 登录，凭据本机加密保存，下次免重扫。",
    selector: '[data-tour="add-account"]',
    tab: "overview",
    preferredPlacement: "right",
    padding: 6,
    radius: 8,
  },
  {
    id: "discover-tasks",
    title: "发现任务",
    description: "输入活动直播间号或链接（默认房间号：守望先锋电竞），自动提取全部掉宝任务。",
    selector: '[data-tour="discover-tasks"]',
    tab: "overview",
    preferredPlacement: "bottom",
    padding: 6,
    radius: 8,
  },
  {
    id: "params",
    title: "调整参数",
    description: "点击这里可修改直播间、线程数（推荐 60~80）与达标自动领奖。",
    selector: '[data-tour="params-trigger"]',
    tab: "overview",
    preferredPlacement: "bottom",
    padding: 6,
    radius: 8,
  },
  {
    id: "actions",
    title: "启动与领奖",
    description: "一键全部开始挂机；任务达标后此处可直接一键领取奖励。",
    selector: '[data-tour="overview-actions"]',
    tab: "overview",
    preferredPlacement: "bottom",
    padding: 6,
    radius: 10,
  },
  {
    id: "settings",
    title: "收尾与更新",
    description: "在设置中可配自动关机、消息推送与检查更新。",
    selector: '[data-tour="nav-settings"]',
    tab: "overview",
    preferredPlacement: "right",
    padding: 6,
    radius: 8,
  },
];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ArrowGeom {
  path: string;
  tipX: number;
  tipY: number;
  headPoints: string;
  startX: number;
  startY: number;
}

const VIEWPORT_MARGIN = 16;
const IDEAL_GAP = 40;
const MIN_GAP = 22;
const CARD_W = 296;

function clamp(v: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, v));
}

function overlapArea(a: Box, b: Box): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

function computeCardBox(
  spot: Box,
  cardW: number,
  cardH: number,
  vw: number,
  vh: number,
  preferred: Placement
): Box {
  const space: Record<Placement, number> = {
    bottom: vh - (spot.y + spot.h) - VIEWPORT_MARGIN,
    top: spot.y - VIEWPORT_MARGIN,
    right: vw - (spot.x + spot.w) - VIEWPORT_MARGIN,
    left: spot.x - VIEWPORT_MARGIN,
  };
  const spotCx = spot.x + spot.w / 2;
  const spotCy = spot.y + spot.h / 2;

  const makeBox = (side: Placement, gap: number): Box => {
    if (side === "bottom") {
      return {
        x: clamp(spotCx - cardW / 2, VIEWPORT_MARGIN, vw - cardW - VIEWPORT_MARGIN),
        y: clamp(spot.y + spot.h + gap, VIEWPORT_MARGIN, vh - cardH - VIEWPORT_MARGIN),
        w: cardW,
        h: cardH,
      };
    }
    if (side === "top") {
      return {
        x: clamp(spotCx - cardW / 2, VIEWPORT_MARGIN, vw - cardW - VIEWPORT_MARGIN),
        y: clamp(spot.y - cardH - gap, VIEWPORT_MARGIN, vh - cardH - VIEWPORT_MARGIN),
        w: cardW,
        h: cardH,
      };
    }
    if (side === "right") {
      return {
        x: clamp(spot.x + spot.w + gap, VIEWPORT_MARGIN, vw - cardW - VIEWPORT_MARGIN),
        y: clamp(spotCy - cardH / 2, VIEWPORT_MARGIN, vh - cardH - VIEWPORT_MARGIN),
        w: cardW,
        h: cardH,
      };
    }
    return {
      x: clamp(spot.x - cardW - gap, VIEWPORT_MARGIN, vw - cardW - VIEWPORT_MARGIN),
      y: clamp(spotCy - cardH / 2, VIEWPORT_MARGIN, vh - cardH - VIEWPORT_MARGIN),
      w: cardW,
      h: cardH,
    };
  };

  const order: Placement[] = [
    preferred,
    ...(["bottom", "right", "top", "left"] as Placement[]).filter((p) => p !== preferred),
  ];

  for (const side of order) {
    const need = side === "bottom" || side === "top" ? cardH + IDEAL_GAP : cardW + IDEAL_GAP;
    if (space[side] >= need) return makeBox(side, IDEAL_GAP);
  }
  for (const side of order) {
    const need = side === "bottom" || side === "top" ? cardH + MIN_GAP : cardW + MIN_GAP;
    if (space[side] >= need) {
      const gap = clamp(
        space[side] - (side === "bottom" || side === "top" ? cardH : cardW),
        MIN_GAP,
        IDEAL_GAP
      );
      return makeBox(side, gap);
    }
  }

  let best = makeBox(preferred, MIN_GAP);
  let bestOv = overlapArea(best, spot);
  for (const side of order.slice(1)) {
    const cand = makeBox(side, MIN_GAP);
    const ov = overlapArea(cand, spot);
    if (ov < bestOv) {
      best = cand;
      bestOv = ov;
    }
  }
  return best;
}

function computeArrow(spot: Box, card: Box): ArrowGeom | null {
  const spotCx = spot.x + spot.w / 2;
  const spotCy = spot.y + spot.h / 2;
  const cardCx = card.x + card.w / 2;
  const cardCy = card.y + card.h / 2;

  const gapBelow = card.y - (spot.y + spot.h);
  const gapAbove = spot.y - (card.y + card.h);
  const gapRight = card.x - (spot.x + spot.w);
  const gapLeft = spot.x - (card.x + card.w);

  if (gapBelow < 8 && gapAbove < 8 && gapRight < 8 && gapLeft < 8) return null;

  let sx = 0;
  let sy = 0;
  let ex = 0;
  let ey = 0;
  let cx1 = 0;
  let cy1 = 0;
  let cx2 = 0;
  let cy2 = 0;

  if (gapBelow >= Math.max(gapAbove, gapRight, gapLeft)) {
    const ax = clamp(spotCx, card.x + 32, card.x + card.w - 32);
    sx = ax;
    sy = card.y - 2;
    ex = clamp(ax, spot.x + 14, spot.x + spot.w - 14);
    ey = spot.y + spot.h + 6;
    const dy = Math.max(12, sy - ey);
    const bow = Math.abs(sx - ex) < 14 ? Math.min(18, dy * 0.38) * (cardCx >= spotCx ? -1 : 1) : 0;
    cx1 = sx + bow;
    cy1 = sy - dy * 0.48;
    cx2 = ex + bow * 0.45;
    cy2 = ey + dy * 0.42;
  } else if (gapAbove >= Math.max(gapBelow, gapRight, gapLeft)) {
    const ax = clamp(spotCx, card.x + 32, card.x + card.w - 32);
    sx = ax;
    sy = card.y + card.h + 2;
    ex = clamp(ax, spot.x + 14, spot.x + spot.w - 14);
    ey = spot.y - 6;
    const dy = Math.max(12, ey - sy);
    const bow = Math.abs(sx - ex) < 14 ? Math.min(18, dy * 0.38) * (cardCx >= spotCx ? -1 : 1) : 0;
    cx1 = sx + bow;
    cy1 = sy + dy * 0.48;
    cx2 = ex + bow * 0.45;
    cy2 = ey - dy * 0.42;
  } else if (gapRight >= Math.max(gapBelow, gapAbove, gapLeft)) {
    const ay = clamp(spotCy, card.y + 28, card.y + card.h - 28);
    sx = card.x - 2;
    sy = ay;
    ex = spot.x + spot.w + 6;
    ey = clamp(ay, spot.y + 12, spot.y + spot.h - 12);
    const dx = Math.max(12, sx - ex);
    const bow = Math.abs(sy - ey) < 14 ? Math.min(16, dx * 0.35) * (cardCy >= spotCy ? -1 : 1) : 0;
    cx1 = sx - dx * 0.48;
    cy1 = sy + bow;
    cx2 = ex + dx * 0.42;
    cy2 = ey + bow * 0.45;
  } else {
    const ay = clamp(spotCy, card.y + 28, card.y + card.h - 28);
    sx = card.x + card.w + 2;
    sy = ay;
    ex = spot.x - 6;
    ey = clamp(ay, spot.y + 12, spot.y + spot.h - 12);
    const dx = Math.max(12, ex - sx);
    const bow = Math.abs(sy - ey) < 14 ? Math.min(16, dx * 0.35) * (cardCy >= spotCy ? -1 : 1) : 0;
    cx1 = sx + dx * 0.48;
    cy1 = sy + bow;
    cx2 = ex - dx * 0.42;
    cy2 = ey + bow * 0.45;
  }

  const angle = Math.atan2(ey - cy2, ex - cx2);
  const headLen = 10;
  const spread = Math.PI / 6;
  const x1 = ex - headLen * Math.cos(angle - spread);
  const y1 = ey - headLen * Math.sin(angle - spread);
  const x2 = ex - headLen * Math.cos(angle + spread);
  const y2 = ey - headLen * Math.sin(angle + spread);
  const lineEndX = ex - 5 * Math.cos(angle);
  const lineEndY = ey - 5 * Math.sin(angle);

  return {
    path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(
      1
    )}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${lineEndX.toFixed(1)} ${lineEndY.toFixed(1)}`,
    tipX: ex,
    tipY: ey,
    headPoints: `${ex.toFixed(1)},${ey.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(
      1
    )} ${x2.toFixed(1)},${y2.toFixed(1)}`,
    startX: sx,
    startY: sy,
  };
}

export interface OnboardingTourProps {
  open: boolean;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onFinish: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  open,
  stepIndex,
  onStepChange,
  onFinish,
  onNavigateTab,
}) => {
  const maskId = `tour-mask-${useId().replace(/:/g, "")}`;
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: document.documentElement.clientWidth || window.innerWidth,
    h: document.documentElement.clientHeight || window.innerHeight,
  }));
  const [spot, setSpot] = useState<Box | null>(null);
  const [cardH, setCardH] = useState(132);
  const prevStepRef = useRef<number | null>(null);
  const [animateTransition, setAnimateTransition] = useState(false);

  const clampedIdx = clamp(stepIndex, 0, TOUR_STEPS.length - 1);
  const step = TOUR_STEPS[clampedIdx];
  const isFirst = clampedIdx === 0;
  const isLast = clampedIdx === TOUR_STEPS.length - 1;

  useEffect(() => {
    if (!open) return;
    onNavigateTab({ kind: step.tab });
  }, [open, step.tab, onNavigateTab]);

  useEffect(() => {
    if (!open) {
      prevStepRef.current = null;
      setAnimateTransition(false);
      return;
    }
    if (prevStepRef.current !== null && prevStepRef.current !== clampedIdx) {
      setAnimateTransition(true);
      const t = window.setTimeout(() => setAnimateTransition(false), 260);
      prevStepRef.current = clampedIdx;
      return () => window.clearTimeout(t);
    }
    prevStepRef.current = clampedIdx;
  }, [open, clampedIdx]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const el = cardRef.current;
    const sync = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setCardH((prev) => (Math.abs(prev - h) < 1 ? prev : h));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, clampedIdx]);

  const measureTarget = useCallback(() => {
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    setViewport((prev) => (prev.w === vw && prev.h === vh ? prev : { w: vw, h: vh }));

    const el = document.querySelector<HTMLElement>(step.selector);
    if (!el) {
      setSpot(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSpot(null);
      return;
    }
    const pad = step.padding ?? 6;
    const x = clamp(rect.left - pad, 4, vw - 12);
    const y = clamp(rect.top - pad, 4, vh - 12);
    const w = clamp(rect.width + pad * 2, 12, vw - x - 4);
    const h = clamp(rect.height + pad * 2, 12, vh - y - 4);
    setSpot((prev) =>
      prev &&
      Math.abs(prev.x - x) < 0.5 &&
      Math.abs(prev.y - y) < 0.5 &&
      Math.abs(prev.w - w) < 0.5 &&
      Math.abs(prev.h - h) < 0.5
        ? prev
        : { x, y, w, h }
    );
  }, [step]);

  useEffect(() => {
    if (!open) return;

    let rafId = 0;
    let observedTarget: HTMLElement | null = null;
    const targetRo = new ResizeObserver(() => measureTarget());

    const syncNow = () => {
      const el = document.querySelector<HTMLElement>(step.selector);
      if (el && observedTarget !== el) {
        if (observedTarget) targetRo.unobserve(observedTarget);
        observedTarget = el;
        targetRo.observe(el);
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      measureTarget();
    };

    syncNow();
    const settleUntil = performance.now() + 400;
    const tick = () => {
      syncNow();
      if (performance.now() < settleUntil) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);

    const docRo = new ResizeObserver(syncNow);
    docRo.observe(document.documentElement);
    const mo = new MutationObserver(() => syncNow());
    mo.observe(document.body, { childList: true, subtree: true, attributes: true });
    document.fonts?.ready?.then(syncNow).catch(() => {});
    const pollId = window.setInterval(syncNow, 250);

    window.addEventListener("resize", syncNow);
    window.addEventListener("scroll", syncNow, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(pollId);
      targetRo.disconnect();
      docRo.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", syncNow);
      window.removeEventListener("scroll", syncNow, true);
    };
  }, [open, step, measureTarget]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onFinish();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (isLast) onFinish();
        else onStepChange(clampedIdx + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (!isFirst) onStepChange(clampedIdx - 1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, clampedIdx, isFirst, isLast, onStepChange, onFinish]);

  if (!open) return null;

  const spotRadius = step.radius ?? 8;
  const effectiveW = Math.min(CARD_W, viewport.w - VIEWPORT_MARGIN * 2);

  let cardStyle: React.CSSProperties;
  let arrow: ArrowGeom | null = null;

  if (!spot) {
    cardStyle = {
      left: "50%",
      top: "50%",
      transform: "translate(-50%, -50%)",
      width: effectiveW,
    };
  } else {
    const box = computeCardBox(
      spot,
      effectiveW,
      cardH,
      viewport.w,
      viewport.h,
      step.preferredPlacement
    );
    cardStyle = { left: box.x, top: box.y, width: effectiveW };
    arrow = computeArrow(spot, { ...box, h: cardH });
  }

  return (
    <div
      className="fixed inset-0 z-[70] select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`引导：${step.title}`}
    >
      {/* Dimmed spotlight cutout mask */}
      <svg className="fixed inset-0 h-full w-full" width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <rect x={0} y={0} width="100%" height="100%" fill="white" />
            {spot && (
              <rect
                x={spot.x}
                y={spot.y}
                width={spot.w}
                height={spot.h}
                rx={spotRadius}
                ry={spotRadius}
                fill="black"
                style={
                  animateTransition
                    ? { transition: "all 220ms cubic-bezier(0.22, 1, 0.36, 1)" }
                    : undefined
                }
              />
            )}
          </mask>
        </defs>
        <rect
          x={0}
          y={0}
          width="100%"
          height="100%"
          fill="rgba(0, 0, 0, 0.56)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Crisp single-color spotlight ring */}
      {spot && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed border-[1.5px] border-[#fb7299]"
          style={{
            left: spot.x,
            top: spot.y,
            width: spot.w,
            height: spot.h,
            borderRadius: spotRadius,
            boxShadow: "0 0 0 3px rgba(251, 114, 153, 0.22)",
            transition: animateTransition
              ? "all 220ms cubic-bezier(0.22, 1, 0.36, 1)"
              : undefined,
          }}
        />
      )}

      {/* Minimal curved SVG pointer arrow */}
      {arrow && (
        <svg
          className="pointer-events-none fixed inset-0 h-full w-full overflow-visible"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <path
            d={arrow.path}
            fill="none"
            stroke="#fb7299"
            strokeWidth={2}
            strokeLinecap="round"
          />
          <circle cx={arrow.startX} cy={arrow.startY} r={3} fill="#fb7299" />
          <polygon points={arrow.headPoints} fill="#fb7299" />
        </svg>
      )}

      {/* Compact single-sentence popover */}
      <div
        ref={cardRef}
        style={{
          ...cardStyle,
          transition:
            spot && animateTransition
              ? "left 220ms cubic-bezier(0.22, 1, 0.36, 1), top 220ms cubic-bezier(0.22, 1, 0.36, 1)"
              : undefined,
        }}
        className="fixed rounded-xl border border-soft bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-pop)]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[12px] font-semibold text-[#fb7299] tabular-nums">
              {clampedIdx + 1}/{TOUR_STEPS.length}
            </span>
            <h3 className="text-[14.5px] font-semibold text-ink">{step.title}</h3>
          </div>
          <button
            type="button"
            onClick={onFinish}
            aria-label="关闭引导"
            className="-mr-1 rounded p-0.5 text-muted transition hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-[13px] leading-relaxed text-sub">{step.description}</p>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`第 ${idx + 1} 步：${s.title}`}
                onClick={() => onStepChange(idx)}
                className={`h-1.5 cursor-pointer rounded-full transition-all ${
                  idx === clampedIdx
                    ? "w-5 bg-[#fb7299]"
                    : "w-1.5 bg-zinc-300 dark:bg-zinc-600"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => onStepChange(clampedIdx - 1)}
                className="btn btn-ghost btn-sm !h-7 !px-2"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? onFinish() : onStepChange(clampedIdx + 1))}
              className="btn btn-brand btn-sm !h-7 !px-3"
            >
              {isLast ? (
                <>
                  完成
                  <Check className="h-3 w-3" />
                </>
              ) : (
                <>
                  下一步
                  <ArrowRight className="h-3 w-3" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
