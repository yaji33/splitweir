import { type ButtonHTMLAttributes, type ReactNode, useState } from "react";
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
    "bg-teal-500 text-teal-950 hover:bg-teal-400 active:bg-teal-500/90 shadow-[0_1px_0_rgba(255,255,255,0.2)_inset]",
  secondary:
    "bg-white/[0.06] text-zinc-100 ring-1 ring-white/[0.09] hover:bg-white/[0.11] hover:ring-white/[0.16]",
  ghost:
    "bg-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100",
  danger:
    "bg-rose-500/10 text-rose-300 ring-1 ring-rose-500/20 hover:bg-rose-500/20",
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
          "inline-flex items-center gap-1 rounded-lg bg-white/[0.045] px-2 py-1 font-mono text-xs text-zinc-300 transition-colors hover:bg-white/[0.1] hover:text-teal-300",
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
          "inline-flex items-center rounded-lg bg-white/[0.045] px-2 py-1 font-mono text-xs text-zinc-300",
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
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/[0.045] px-2 py-1 font-mono text-xs text-zinc-300 transition-colors hover:bg-white/[0.1] hover:text-white",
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
      ? { dot: "bg-teal-400", text: "text-teal-300" }
      : status === "Cancelled"
      ? { dot: "bg-zinc-500", text: "text-zinc-400" }
      : { dot: "bg-amber-400", text: "text-amber-300" };

  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", styles.text)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", styles.dot)} />
      {status}
    </span>
  );
}

export const INPUT_CLASSES =
  "h-10 w-full rounded-xl bg-white/[0.04] px-3 text-sm text-zinc-100 ring-1 ring-white/[0.08] placeholder:text-zinc-500 transition-all focus:bg-white/[0.06] focus:outline-none focus:ring-teal-500/70 disabled:opacity-50";
