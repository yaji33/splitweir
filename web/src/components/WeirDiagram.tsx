import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CopySimple, QrCode, Waves } from "@phosphor-icons/react";
import { QRCodeSVG } from "qrcode.react";
import { bpsToPercent, shortAddr, splitShareStroops, stroopsToXlm } from "../lib/config";
import { cn } from "../lib/cn";
import type { SplitRule } from "../lib/stellar";

const CHANNEL_COLORS = [
  "#14b8a6",
  "#38bdf8",
  "#f59e0b",
  "#a78bfa",
  "#fb7185",
  "#34d399",
];

interface WeirDiagramProps {
  muxedAddress?: string;
  invoiceId?: bigint | string;
  amountStroops: bigint;
  isOpenAmount?: boolean;
  amountInput?: string;
  onAmountChange?: (value: string) => void;
  splits: SplitRule[];
  pulsing?: boolean;
  settled?: boolean;
  showQrToggle?: boolean;
  className?: string;
}

export function WeirDiagram({
  muxedAddress,
  invoiceId,
  amountStroops,
  isOpenAmount = false,
  amountInput = "",
  onAmountChange,
  splits,
  pulsing = false,
  settled = false,
  showQrToggle = true,
  className,
}: WeirDiagramProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const validBpsSum = splits.reduce((a, b) => a + (Number.isFinite(b.bps) ? b.bps : 0), 0);
  const shares =
    amountStroops > 0n && validBpsSum === 10_000
      ? splitShareStroops(amountStroops, splits)
      : splits.map(() => 0n);

  const copyW = async () => {
    if (!muxedAddress) return;
    await navigator.clipboard.writeText(muxedAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const count = Math.max(1, splits.length);
  const svgHeight = Math.max(140, count * 68);
  const startY = svgHeight / 2;

  return (
    <div className={cn("relative rounded-2xl bg-surface p-5 ring-1 ring-white/[0.06] sm:p-6", className)}>
      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[minmax(0,220px)_1fr_minmax(0,240px)] md:gap-0">
        <div className="relative z-10 flex flex-col gap-3 rounded-2xl bg-raised p-4 ring-1 ring-white/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
              <Waves className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
              {invoiceId !== undefined ? `#${String(invoiceId)}` : "Preview"}
            </span>
            {muxedAddress && showQrToggle && (
              <button
                type="button"
                onClick={() => setQrOpen((v) => !v)}
                aria-label="Toggle deposit QR"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/[0.05] text-zinc-400 transition-colors hover:bg-white/[0.1] hover:text-teal-300"
              >
                <QrCode className="h-4 w-4" weight="duotone" />
              </button>
            )}
          </div>

          {isOpenAmount && onAmountChange ? (
            <div className="flex items-baseline gap-2">
              <input
                value={amountInput}
                onChange={(e) => onAmountChange(e.target.value)}
                aria-label="Payment amount in XLM"
                className="w-full min-w-0 bg-transparent font-mono text-3xl font-semibold tracking-tight text-white tabular-nums outline-none"
                placeholder="10"
              />
              <span className="shrink-0 text-xs font-semibold tracking-wide text-zinc-400">
                XLM
              </span>
            </div>
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-3xl font-semibold tracking-tight text-white tabular-nums">
                {amountStroops > 0n ? stroopsToXlm(amountStroops) : "0"}
              </span>
              <span className="text-xs font-semibold tracking-wide text-zinc-400">
                XLM
              </span>
            </div>
          )}

          {muxedAddress && (
            <button
              type="button"
              onClick={copyW}
              title={muxedAddress}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-black/30 px-2.5 py-1.5 font-mono text-[11px] text-teal-300 transition-colors hover:bg-black/50"
            >
              <span className="truncate">{shortAddr(muxedAddress, 8, 6)}</span>
              {copied ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-teal-400" weight="bold" />
              ) : (
                <CopySimple className="h-3.5 w-3.5 shrink-0 opacity-70" />
              )}
            </button>
          )}
        </div>

        <div className="hidden md:block">
          <svg
            viewBox={`0 0 180 ${svgHeight}`}
            className="w-full overflow-visible"
            style={{ height: svgHeight }}
            aria-hidden="true"
          >
            {splits.map((s, idx) => {
              const targetY =
                count === 1 ? svgHeight / 2 : ((idx + 0.5) / count) * svgHeight;
              const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
              const d = `M 0 ${startY} C 75 ${startY}, 105 ${targetY}, 180 ${targetY}`;
              const ratio = validBpsSum > 0 ? s.bps / validBpsSum : 1 / count;
              const strokeWidth = Math.max(1.75, Math.min(6, 1.5 + ratio * 5.5));

              return (
                <g key={idx}>
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeOpacity={pulsing || settled ? 0.55 : 0.24}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                  />
                  {(pulsing || settled) && (
                    <motion.path
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      initial={{ pathLength: 0.28, pathOffset: 0, opacity: 0.95 }}
                      animate={{
                        pathOffset: [0, 1],
                        opacity: pulsing ? [0.2, 1, 0.2] : [0.4, 0.9, 0.4],
                      }}
                      transition={{
                        duration: pulsing ? 0.95 : 2.6,
                        repeat: Infinity,
                        ease: "easeInOut",
                        delay: idx * 0.14,
                      }}
                    />
                  )}
                  <circle cx={0} cy={startY} r={3.5} fill="#14b8a6" />
                  <circle cx={180} cy={targetY} r={3.5} fill={color} />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="flex flex-col gap-2.5 md:hidden">
          <div className="mx-auto h-4 w-px bg-gradient-to-b from-teal-500/60 to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col gap-2.5">
          {splits.map((s, idx) => {
            const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
            const recipientLabel =
              s.recipient && s.recipient.startsWith("G")
                ? shortAddr(s.recipient, 5, 4)
                : `Channel ${idx + 1}`;

            return (
              <motion.div
                key={`${idx}-${s.recipient}`}
                layout
                className="flex items-center justify-between gap-3 rounded-xl bg-raised px-3.5 py-2.5 ring-1 ring-white/[0.06]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate font-mono text-xs text-zinc-200">
                      {recipientLabel}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500 tabular-nums">
                      {bpsToPercent(s.bps)}
                      {idx === 0 ? " · primary" : ""}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-sm font-semibold text-white tabular-nums">
                  {amountStroops > 0n && validBpsSum === 10_000
                    ? stroopsToXlm(shares[idx])
                    : "—"}
                </span>
              </motion.div>
            );
          })}
        </div>
      </div>

      <AnimatePresence>
        {qrOpen && muxedAddress && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-5 flex flex-col items-start gap-4 rounded-xl bg-black/30 p-4 sm:flex-row sm:items-center">
              <div className="rounded-xl bg-white p-2">
                <QRCodeSVG value={muxedAddress} size={96} />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="text-xs font-medium text-zinc-300">
                  CAP-84 deposit address · no memo
                </div>
                <p className="break-all font-mono text-[11px] leading-relaxed text-zinc-400">
                  {muxedAddress}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
