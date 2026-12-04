import React, { useEffect, useId, useRef } from "react";
import { User, X } from "lucide-react";
import type { AccountStatusKey } from "../utils/format";
import { Tooltip } from "./Tooltip";

/* ------------------------------------------------------------------ */
/* IconButton: icon-only button with instant tooltip + aria-label       */
/* ------------------------------------------------------------------ */

interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  label: string;
  icon: React.ReactNode;
  badge?: number;
  active?: boolean;
  bordered?: boolean;
  size?: "sm" | "md";
  tooltipPlacement?: "top" | "bottom";
}

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  icon,
  badge,
  active,
  bordered = false,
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
        bordered ? "icon-btn-bordered" : ""
      } ${active ? "icon-btn-active" : ""} ${className}`}
      {...rest}
    >
      {icon}
      {badge !== undefined && badge > 0 && (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  </Tooltip>
);

/* ------------------------------------------------------------------ */
/* Quiet semantic status indicator (no GPU-draining infinite ping)      */
/* ------------------------------------------------------------------ */

const STATUS_DOT: Record<AccountStatusKey, string> = {
  running: "bg-emerald-500",
  starting: "bg-sky-500",
  stopping: "bg-amber-500",
  completed: "bg-emerald-500",
  error: "bg-rose-500",
  expired: "bg-rose-500",
  idle: "bg-zinc-400 dark:bg-zinc-500",
};

const STATUS_BADGE: Record<AccountStatusKey, string> = {
  running:
    "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:bg-emerald-500/16 dark:text-emerald-300 dark:border-emerald-500/28",
  starting:
    "bg-sky-500/12 text-sky-700 border-sky-500/25 dark:bg-sky-500/16 dark:text-sky-300 dark:border-sky-500/28",
  stopping:
    "bg-amber-500/12 text-amber-700 border-amber-500/25 dark:bg-amber-500/16 dark:text-amber-300 dark:border-amber-500/28",
  completed:
    "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:bg-emerald-500/16 dark:text-emerald-300 dark:border-emerald-500/28",
  error:
    "bg-rose-500/12 text-rose-700 border-rose-500/25 dark:bg-rose-500/16 dark:text-rose-300 dark:border-rose-500/28",
  expired:
    "bg-rose-500/12 text-rose-700 border-rose-500/25 dark:bg-rose-500/16 dark:text-rose-300 dark:border-rose-500/28",
  idle: "bg-[var(--bg-subtle)] text-muted border-soft",
};

export function statusDotClass(key: AccountStatusKey): string {
  return STATUS_DOT[key];
}

export const StatusLabel: React.FC<{
  status: AccountStatusKey;
  label: string;
  className?: string;
}> = ({ status, label, className = "" }) => (
  <span
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[12px] font-medium leading-tight ${STATUS_BADGE[status]} ${className}`}
  >
    <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
    {label}
  </span>
);

/** Alias kept for compatibility with existing call sites. */
export const StatusPill = StatusLabel;

/* ------------------------------------------------------------------ */
/* Avatar                                                               */
/* ------------------------------------------------------------------ */

export const Avatar: React.FC<{
  src?: string | null;
  alt: string;
  size?: number;
  status?: AccountStatusKey;
  rounded?: "full" | "lg";
}> = ({ src, alt, size = 32, status, rounded = "full" }) => {
  const radius = rounded === "full" ? "rounded-full" : "rounded-lg";
  const dot = Math.max(8, Math.round(size * 0.26));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {src ? (
        <img
          src={src}
          alt={alt}
          draggable={false}
          className={`h-full w-full object-cover ${radius} ring-1 ring-black/6 dark:ring-white/10`}
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center ${radius} bg-[var(--bg-subtle)] text-muted ring-1 ring-[var(--border-soft)]`}
          aria-label={alt}
        >
          <User style={{ width: size * 0.48, height: size * 0.48 }} />
        </div>
      )}
      {status && (
        <span
          aria-hidden="true"
          className={`absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-[var(--ring-surface)] ${STATUS_DOT[status]}`}
          style={{ width: dot, height: dot }}
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Minimal single-hue progress bar                                      */
/* ------------------------------------------------------------------ */

export const ProgressBar: React.FC<{
  percent: number;
  tone?: "brand" | "success" | "warn" | "neutral" | "ink";
  height?: number;
  className?: string;
  label?: string;
}> = ({ percent, tone = "brand", height = 6, className = "", label }) => {
  const pct = Math.max(0, Math.min(100, percent));
  const fill =
    tone === "brand"
      ? "bg-[#fb7299]"
      : tone === "success"
      ? "bg-emerald-500"
      : tone === "warn"
      ? "bg-amber-500"
      : tone === "neutral"
      ? "bg-zinc-400 dark:bg-zinc-500"
      : "bg-[var(--ink-solid)]";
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
        className={`h-full rounded-full transition-[width] duration-300 ease-out ${fill}`}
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
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-soft pb-3.5">
    <div className="min-w-0">
      <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
      {subtitle && <div className="mt-0.5 text-xs text-muted">{subtitle}</div>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
  </div>
);

/* ------------------------------------------------------------------ */
/* Modal: Esc / backdrop close, aria-modal, clean hairline border       */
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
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
        className={`animate-pop flex max-h-[86vh] w-full ${maxW} flex-col overflow-hidden rounded-xl border border-soft bg-[var(--bg-surface)] shadow-[var(--shadow-pop)] outline-none`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-soft px-5 py-3.5">
          <div className="min-w-0">
            <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold text-ink">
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
            className="btn-ghost -mr-1.5 -mt-0.5 rounded-md p-1 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={`flex-1 overflow-y-auto ${bodyClassName}`}>{children}</div>
        {footer && (
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 border-t border-soft px-5 py-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Slide-over Drawer (for low-frequency parameters / inspectors)        */
/* ------------------------------------------------------------------ */

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const Drawer: React.FC<DrawerProps> = ({
  open,
  onClose,
  title,
  footer,
  children,
}) => {
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-drawer flex h-full w-full max-w-[420px] flex-col border-l border-soft bg-[var(--bg-surface)] shadow-[var(--shadow-pop)]"
      >
        <div className="flex items-center justify-between border-b border-soft px-5 py-3.5">
          <h3 id={titleId} className="text-sm font-semibold text-ink">
            {title}
          </h3>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="btn-ghost -mr-1 rounded-md p-1 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="surface-subtle flex items-center justify-between gap-2 border-t border-soft px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Toggle switch                                                        */
/* ------------------------------------------------------------------ */

export const Switch: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
}> = ({ checked, onChange, label, description, className = "" }) => (
  <label
    className={`flex cursor-pointer items-center justify-between gap-4 ${className}`}
  >
    <span className="min-w-0">
      <span className="block text-[14px] font-medium text-ink">{label}</span>
      {description && (
        <span className="mt-0.5 block text-[12.5px] leading-relaxed text-muted">
          {description}
        </span>
      )}
    </span>
    <span className="relative inline-flex shrink-0">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span className="h-[22px] w-10 rounded-full bg-zinc-300 transition peer-checked:bg-[#fb7299] peer-focus-visible:ring-2 peer-focus-visible:ring-[#fb7299] peer-focus-visible:ring-offset-2 dark:bg-zinc-600" />
      <span className="absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-xs transition peer-checked:translate-x-[18px]" />
    </span>
  </label>
);
