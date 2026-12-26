import { bpsToPercent, shortAddr, splitShareStroops, stroopsToXlm } from "../lib/config";

export interface SplitRuleView {
  recipient: string;
  bps: number;
}

const SEGMENT_COLORS = [
  "#0f5c4d",
  "#2f7d6b",
  "#b45309",
  "#4f5d75",
  "#7c5d3b",
  "#52504a",
];

interface SplitBarProps {
  splits: SplitRuleView[];
  totalStroops?: bigint;
  compact?: boolean;
}

export function SplitBar({ splits, totalStroops = 0n, compact = false }: SplitBarProps) {
  const validTotalBps = splits.reduce((acc, s) => acc + (Number.isFinite(s.bps) ? s.bps : 0), 0);
  const denom = validTotalBps > 0 ? validTotalBps : 10_000;
  const shares =
    totalStroops > 0n && validTotalBps === 10_000
      ? splitShareStroops(totalStroops, splits)
      : splits.map(() => 0n);

  return (
    <div className="space-y-3">
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-linen"
        role="img"
        aria-label="Payment split proportions"
      >
        {splits.map((split, idx) => {
          const width = Math.max(0, (split.bps / denom) * 100);
          if (width <= 0) return null;
          return (
            <div
              key={`${split.recipient}-${idx}`}
              style={{
                width: `${width}%`,
                backgroundColor: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
              }}
              className={idx > 0 ? "border-l border-sheet" : ""}
              title={`${bpsToPercent(split.bps)} → ${split.recipient}`}
            />
          );
        })}
      </div>

      {!compact && (
        <ul className="divide-y divide-hairline border-t border-hairline">
          {splits.map((split, idx) => (
            <li
              key={`${split.recipient}-${idx}`}
              className="flex items-center justify-between gap-3 py-2 text-sm"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
                  }}
                />
                <span className="font-mono text-xs text-ink truncate">
                  {shortAddr(split.recipient, 7, 6)}
                </span>
                {idx === 0 && (
                  <span className="rounded-full bg-linen px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                    Primary
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3 tabular-nums">
                <span className="font-mono text-xs font-medium text-ink-muted">
                  {bpsToPercent(split.bps)}
                </span>
                {totalStroops > 0n && validTotalBps === 10_000 && (
                  <span className="font-mono text-xs font-semibold text-ink">
                    {stroopsToXlm(shares[idx])} XLM
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
