import React, { useEffect, useId, useRef } from "react";
import { User, X } from "lucide-react";
import type { AccountStatusKey } from "../utils/format";
import { Tooltip } from "./Tooltip";

/* ------------------------------------------------------------------ */
/* IconButton: icon-only button with an instant tooltip + aria-label    */
/* ------------------------------------------------------------------ */

interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  label: string;
  icon: React.ReactNode;
  badge?: number;
  active?: boolean;
  size?: "sm" | "md";
  tooltipPlacement?: "top" | "bottom";
}

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  icon,
  badge,
  active,
  size = "md",
  tooltipPlacement = "top",
  className = "",
  ...rest
}) => (
  <Tooltip label={label} placement={tooltipPlacement}>
    <button
      type="button"
      aria-label={label}
      className={`icon-btn ${size === "sm" ? "icon-btn-sm" : ""} ${
        active ? "icon-btn-active" : ""
      } ${className}`}
      {...rest}
    >
      {icon}
      {badge !== undefined && badge > 0 && (
        <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[var(--bg-surface)]">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  </Tooltip>
);

/* ------------------------------------------------------------------ */
/* Status pill: text + colored dot (never color-only)                   */
/* ------------------------------------------------------------------ */

const STATUS_STYLES: Record<AccountStatusKey, { pill: string; dot: string }> = {
  running: {
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  starting: {
    pill: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
  stopping: {
    pill: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  completed: {
    pill: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
    dot: "bg-violet-500",
  },
  error: {
    pill: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
    dot: "bg-rose-500",
  },
  expired: {
    pill: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
    dot: "bg-rose-500",
  },
  idle: {
    pill: "surface-subtle text-muted",
    dot: "bg-slate-400 dark:bg-slate-500",
  },
};

export function statusDotClass(key: AccountStatusKey): string {
  return STATUS_STYLES[key].dot;
}

export const StatusPill: React.FC<{
  status: AccountStatusKey;
  label: string;
  className?: string;
}> = ({ status, label, className = "" }) => {
  const s = STATUS_STYLES[status];
  const pulsing = status === "running" || status === "starting";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${s.pill} ${className}`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {pulsing && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${s.dot}`}
          />
        )}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${s.dot}`} />
      </span>
      {label}
    </span>
  );
};

/* ------------------------------------------------------------------ */
/* Avatar                                                               */
/* ------------------------------------------------------------------ */

export const Avatar: React.FC<{
  src?: string | null;
  alt: string;
  size?: number;
  status?: AccountStatusKey;
  rounded?: "full" | "xl";
}> = ({ src, alt, size = 40, status, rounded = "full" }) => {
  const radius = rounded === "full" ? "rounded-full" : "rounded-xl";
  const dot = Math.max(10, Math.round(size * 0.28));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {src ? (
        <img
          src={src}
          alt={alt}
          draggable={false}
          className={`h-full w-full object-cover ${radius} ring-1 ring-black/5 dark:ring-white/10`}
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center ${radius} bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300`}
          aria-label={alt}
        >
          <User style={{ width: size * 0.5, height: size * 0.5 }} />
        </div>
      )}
      {status && (
        <span
          aria-hidden="true"
          className={`absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-[var(--ring-surface)] ${statusDotClass(
            status
          )}`}
          style={{ width: dot, height: dot }}
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Progress bar                                                         */
/* ------------------------------------------------------------------ */

export const ProgressBar: React.FC<{
  percent: number;
  tone?: "brand" | "success" | "warn" | "info";
  height?: number;
  className?: string;
  label?: string;
}> = ({ percent, tone = "brand", height = 6, className = "", label }) => {
  const pct = Math.max(0, Math.min(100, percent));
  const fill =
    tone === "success"
      ? "bg-emerald-500"
      : tone === "warn"
      ? "bg-amber-500"
      : tone === "info"
      ? "bg-sky-500"
      : "bg-brand-gradient";
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className={`w-full overflow-hidden rounded-full bg-track ${className}`}
      style={{ height }}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ease-out ${fill}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Page header                                                          */
/* ------------------------------------------------------------------ */

export const PageHeader: React.FC<{
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
    <div className="min-w-0">
      <h2 className="text-xl font-bold tracking-tight text-ink">{title}</h2>
      {subtitle && <div className="mt-0.5 text-sm text-muted">{subtitle}</div>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

/* ------------------------------------------------------------------ */
/* Modal: Esc / backdrop close, aria-modal, initial focus, scroll body  */
/* ------------------------------------------------------------------ */

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  width?: "sm" | "md" | "lg";
  /** Disable closing by Esc/backdrop (e.g. while submitting). */
  dismissible?: boolean;
  bodyClassName?: string;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  footer,
  children,
  width = "md",
  dismissible = true,
  bodyClassName = "p-5",
}) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissibleRef.current) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    // Focus the panel so Esc works immediately and screen readers announce it.
    const t = window.setTimeout(() => panelRef.current?.focus(), 0);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(t);
      prevFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const maxW =
    width === "sm" ? "max-w-md" : width === "lg" ? "max-w-2xl" : "max-w-xl";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissible) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`animate-pop flex max-h-[88vh] w-full ${maxW} flex-col overflow-hidden rounded-2xl border border-soft bg-[var(--bg-surface)] shadow-[var(--shadow-pop)] outline-none`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-soft px-5 py-4">
          <div className="min-w-0">
            <h3 id={titleId} className="flex items-center gap-2 text-base font-bold text-ink">
              {icon}
              <span className="truncate">{title}</span>
            </h3>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            disabled={!dismissible}
            className="btn-ghost -mr-1.5 -mt-0.5 rounded-lg p-1.5 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className={`flex-1 overflow-y-auto ${bodyClassName}`}>{children}</div>
        {footer && (
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 border-t border-soft px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Toggle switch (accessible checkbox styled as switch)                 */
/* ------------------------------------------------------------------ */

export const Switch: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
}> = ({ checked, onChange, label, description, className = "" }) => (
  <label
    className={`flex cursor-pointer items-start justify-between gap-3 ${className}`}
  >
    <span className="min-w-0">
      <span className="block text-sm font-semibold text-ink">{label}</span>
      {description && (
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">
          {description}
        </span>
      )}
    </span>
    <span className="relative mt-0.5 inline-flex shrink-0">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span className="h-5 w-9 rounded-full bg-slate-300 transition peer-checked:bg-[#fb7299] peer-focus-visible:ring-2 peer-focus-visible:ring-pink-400 peer-focus-visible:ring-offset-2 dark:bg-slate-600" />
      <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
    </span>
  </label>
);
