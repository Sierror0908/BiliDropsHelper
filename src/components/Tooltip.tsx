import React from "react";

interface TooltipProps {
  label: string;
  placement?: "top" | "bottom" | "right";
  children: React.ReactNode;
  /** Render as a full-width block wrapper instead of inline. */
  block?: boolean;
}

/**
 * Instant hover/focus tooltip replacing slow native `title` attributes.
 * Purely visual: interactive children must carry their own aria-label.
 */
export const Tooltip: React.FC<TooltipProps> = ({
  label,
  placement = "top",
  children,
  block = false,
}) => {
  const posClass =
    placement === "bottom"
      ? "top-full left-1/2 -translate-x-1/2 mt-2"
      : placement === "right"
      ? "left-full top-1/2 -translate-y-1/2 ml-2"
      : "bottom-full left-1/2 -translate-x-1/2 mb-2";

  return (
    <span className={`group/tip relative ${block ? "flex w-full" : "inline-flex"}`}>
      {children}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-100 delay-75 group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100 dark:bg-slate-100 dark:text-slate-900 ${posClass}`}
      >
        {label}
      </span>
    </span>
  );
};
