import React from "react";

interface TooltipProps {
  label: string;
  placement?: "top" | "bottom";
  children: React.ReactNode;
}

/**
 * Zero-delay instant hover tooltip replacing slow native browser `title` attributes.
 */
export const Tooltip: React.FC<TooltipProps> = ({
  label,
  placement = "top",
  children,
}) => {
  const posClass =
    placement === "bottom"
      ? "top-full left-1/2 -translate-x-1/2 mt-2"
      : "bottom-full left-1/2 -translate-x-1/2 mb-2";

  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-all duration-100 group-hover/tip:opacity-100 dark:bg-slate-100 dark:text-slate-900 ${posClass}`}
      >
        {label}
      </span>
    </span>
  );
};
