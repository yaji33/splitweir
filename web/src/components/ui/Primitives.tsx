import { type ButtonHTMLAttributes, type ReactNode, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, CircleNotch, CopySimple } from "@phosphor-icons/react";
import { cn } from "../../lib/cn";
import { shortAddr } from "../../lib/config";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-b from-teal-400 to-teal-500 text-teal-950 font-semibold hover:from-teal-300 hover:to-teal-400 active:scale-[0.99] shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_10px_28px_-10px_rgba(20,184,166,0.55)]",
  secondary:
    "bg-white/[0.065] text-zinc-100 hover:bg-white/[0.11] active:scale-[0.99] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
  ghost:
    "bg-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100",
  danger:
    "bg-rose-500/12 text-rose-300 hover:bg-rose-500/20 shadow-[inset_0_1px_0_rgba(251,113,133,0.12)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-5 text-sm gap-2 rounded-xl",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-45",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...rest}
    >
      {loading && <CircleNotch className="h-4 w-4 animate-spin" weight="bold" />}
      {children}
    </button>
  );
}

interface AddressChipProps {
  value: string;
  label?: string;
  href?: string;
  head?: number;
  tail?: number;
  copyable?: boolean;
  className?: string;
}

export function AddressChip({
  value,
  label,
  href,
  head = 6,
  tail = 5,
  copyable = true,
  className,
}: AddressChipProps) {
  const [copied, setCopied] = useState(false);
  const display = label ?? shortAddr(value, head, tail);

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={cn(
          "inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-xs text-zinc-300 transition-colors hover:bg-white/[0.1] hover:text-teal-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]",
          className
        )}
      >
        <span>{display}</span>
        <ArrowUpRight className="h-3 w-3 shrink-0 opacity-70" weight="bold" />
      </a>
    );
  }

  if (!copyable) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-xs text-zinc-300",
          className
        )}
      >
        {display}
      </span>
    );
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={value}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-xs text-zinc-300 transition-colors hover:bg-white/[0.1] hover:text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]",
        className
      )}
    >
      <span>{display}</span>
      {copied ? (
        <Check className="h-3 w-3 shrink-0 text-teal-400" weight="bold" />
      ) : (
        <CopySimple className="h-3 w-3 shrink-0 opacity-60" weight="regular" />
      )}
    </button>
  );
}

export function StatusDot({ status }: { status: "Open" | "Paid" | "Cancelled" }) {
  const styles =
    status === "Paid"
      ? { dot: "bg-teal-400", text: "text-teal-300", pulse: false }
      : status === "Cancelled"
      ? { dot: "bg-zinc-500", text: "text-zinc-400", pulse: false }
      : { dot: "bg-amber-400", text: "text-amber-300", pulse: true };

  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", styles.text)}>
      <span className="relative flex h-2 w-2 items-center justify-center">
        {styles.pulse && (
          <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-50", styles.dot)} />
        )}
        <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", styles.dot)} />
      </span>
      {status}
    </span>
  );
}

export function Tooltip({
  content,
  align = "center",
  side = "top",
  className,
  children,
}: {
  content: string;
  align?: "left" | "center" | "right";
  side?: "top" | "bottom";
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  if (!content) {
    return <span className={cn("inline-flex", className)}>{children}</span>;
  }

  const sideClass = side === "top" ? "bottom-full mb-2" : "top-full mt-2";
  const alignClass =
    align === "left"
      ? "left-0"
      : align === "right"
      ? "right-0"
      : "left-1/2 -translate-x-1/2";

  return (
    <span
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      <AnimatePresence>
        {open && (
          <motion.span
            role="tooltip"
            initial={{ opacity: 0, y: side === "top" ? 4 : -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className={cn(
              "pointer-events-none absolute z-50 w-56 rounded-xl bg-elevated/95 px-3 py-2 text-left text-[11px] font-normal leading-snug text-zinc-200 shadow-[0_18px_40px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-md",
              sideClass,
              alignClass
            )}
          >
            {content}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

export const INPUT_CLASSES =
  "h-10 w-full rounded-xl bg-black/25 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition-all shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] focus:bg-black/35 focus:outline-none focus:shadow-[inset_0_0_0_1.5px_rgba(20,184,166,0.65)] disabled:opacity-50";
