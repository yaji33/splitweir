import { cn } from "../../lib/cn";

interface IconProps {
  className?: string;
}

export function WeirMark({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-7 w-7 shrink-0", className)} aria-hidden="true">
      <defs>
        <linearGradient id="weir-mark-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e2432" />
          <stop offset="100%" stopColor="#10131a" />
        </linearGradient>
        <linearGradient id="weir-mark-flow" x1="6" y1="16" x2="26" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#5eead4" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#weir-mark-bg)" />
      <path
        d="M6.5 16h5.5c3.2 0 4.6-6.5 8.5-6.5h5M12 16h13.5M12 16c3.2 0 4.6 6.5 8.5 6.5h5"
        stroke="url(#weir-mark-flow)"
        strokeWidth="2.1"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="6.5" cy="16" r="2" fill="#2dd4bf" />
      <circle cx="25.5" cy="9.5" r="1.75" fill="#5eead4" />
      <circle cx="25.5" cy="16" r="1.75" fill="#38bdf8" />
      <circle cx="25.5" cy="22.5" r="1.75" fill="#f59e0b" />
    </svg>
  );
}

export function SplitFlowIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} fill="none" aria-hidden="true">
      <path
        d="M3.5 12h4.2c2.5 0 3.7-5 6.8-5h5.5M7.7 12H20M7.7 12c2.5 0 3.7 5 6.8 5h5.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="3.5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="20" cy="7" r="1.4" fill="currentColor" />
      <circle cx="20" cy="12" r="1.4" fill="currentColor" />
      <circle cx="20" cy="17" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function MuxNodeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <circle cx="12" cy="12" r="6.5" stroke="currentColor" strokeWidth="1.6" strokeOpacity="0.65" />
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.3" strokeDasharray="3 3" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function ContractPrismIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-3.5 w-3.5", className)} fill="none" aria-hidden="true">
      <path
        d="M12 3L4.5 7.2v9.6L12 21l7.5-4.2V7.2L12 3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M4.5 7.2L12 11.4l7.5-4.2M12 11.4V21" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeOpacity="0.7" />
    </svg>
  );
}

export function TerminalCodeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} fill="none" aria-hidden="true">
      <rect x="3" y="4.5" width="18" height="15" rx="3.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M7.5 10l3 2.5-3 2.5M12.5 15h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LedgerStreamIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} fill="none" aria-hidden="true">
      <path d="M4 6.5h11M4 12h16M4 17.5h11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16.5 4.2L19 6.5l-2.5 2.3M16.5 15.2l2.5 2.3-2.5 2.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.85" />
    </svg>
  );
}

export function FlowChevronDownIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 36 28" className={cn("h-7 w-9", className)} fill="none" aria-hidden="true">
      <path d="M18 2v9c0 4-9 5-9 10v3" stroke="#14b8a6" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.65" />
      <path d="M18 2v22" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.65" />
      <path d="M18 2v9c0 4 9 5 9 10v3" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.65" />
      <circle cx="9" cy="24" r="2" fill="#14b8a6" />
      <circle cx="18" cy="24" r="2" fill="#38bdf8" />
      <circle cx="27" cy="24" r="2" fill="#f59e0b" />
    </svg>
  );
}
