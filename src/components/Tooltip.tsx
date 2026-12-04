import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface TooltipProps {
  label: string;
  placement?: "top" | "bottom" | "right";
  children: React.ReactNode;
  /** Render as a full-width block wrapper instead of inline. */
  block?: boolean;
}

const VIEWPORT_PAD = 8;
const GAP = 8;

/**
 * Portal-rendered hover/focus tooltip with automatic viewport clamping and flip.
 * Never clips inside overflow-hidden containers or overflows window boundaries.
 */
export const Tooltip: React.FC<TooltipProps> = ({
  label,
  placement = "top",
  children,
  block = false,
}) => {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: -9999,
    top: -9999,
    ready: false,
  });

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;

    const tr = trigger.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;

    let eff = placement;
    if (eff === "top" && tr.top - th - GAP < VIEWPORT_PAD && tr.bottom + th + GAP <= vh - VIEWPORT_PAD) {
      eff = "bottom";
    } else if (eff === "bottom" && tr.bottom + th + GAP > vh - VIEWPORT_PAD && tr.top - th - GAP >= VIEWPORT_PAD) {
      eff = "top";
    } else if (eff === "right" && tr.right + tw + GAP > vw - VIEWPORT_PAD && tr.left - tw - GAP >= VIEWPORT_PAD) {
      eff = "top";
    }

    let left = 0;
    let top = 0;

    if (eff === "right") {
      left = tr.right + GAP;
      top = tr.top + tr.height / 2 - th / 2;
    } else if (eff === "bottom") {
      left = tr.left + tr.width / 2 - tw / 2;
      top = tr.bottom + GAP;
    } else {
      left = tr.left + tr.width / 2 - tw / 2;
      top = tr.top - th - GAP;
    }

    left = Math.max(VIEWPORT_PAD, Math.min(vw - tw - VIEWPORT_PAD, left));
    top = Math.max(VIEWPORT_PAD, Math.min(vh - th - VIEWPORT_PAD, top));

    setPos({ left: Math.round(left), top: Math.round(top), ready: true });
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) {
      setPos({ left: -9999, top: -9999, ready: false });
      return;
    }
    updatePosition();
  }, [open, label, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("blur", hide);
    };
  }, [open, updatePosition]);

  return (
    <span
      ref={triggerRef}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocusCapture={() => setOpen(true)}
      onBlurCapture={() => setOpen(false)}
      onMouseDown={() => setOpen(false)}
      className={block ? "flex w-full" : "inline-flex"}
    >
      {children}
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            ref={tipRef}
            role="tooltip"
            style={{ left: pos.left, top: pos.top, opacity: pos.ready ? 1 : 0 }}
            className="pointer-events-none fixed z-[90] max-w-[260px] truncate rounded-md border border-white/10 bg-[#181b22] px-2.5 py-1 text-xs font-medium text-[#f3f5f8] shadow-lg transition-opacity duration-100 dark:border-white/15 dark:bg-[#2d3340] dark:text-[#f8fafc]"
          >
            {label}
          </span>,
          document.body
        )}
    </span>
  );
};
