import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CopySimple, DownloadSimple, QrCode, Waves } from "@phosphor-icons/react";
import { QRCodeSVG } from "qrcode.react";
import {
  EXPLORER_ACCOUNT_URL,
  EXPLORER_CONTRACT_URL,
  bpsToPercent,
  formatTokenAmount,
  shortAddr,
  splitShareStroops,
} from "../lib/config";
import { cn } from "../lib/cn";
import type { SplitRule } from "../lib/stellar";
import { ContractPrismIcon, FlowChevronDownIcon } from "./ui/Icons";
import { Tooltip } from "./ui/Primitives";

const CHANNEL_COLORS = [
  "#14b8a6",
  "#38bdf8",
  "#f59e0b",
  "#a78bfa",
  "#fb7185",
  "#34d399",
];

const QUICK_AMOUNTS = ["5", "10", "25", "100"];
const RECIPIENT_CARD_HEIGHT = 68;
const RECIPIENT_CARD_GAP = 10;

function formatCompactBalance(stroops: bigint): string {
  const num = Number(stroops) / 10_000_000;
  if (!Number.isFinite(num)) return formatTokenAmount(stroops);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

interface WeirDiagramProps {
  muxedAddress?: string;
  invoiceId?: bigint | string;
  amountStroops: bigint;
  tokenSymbol?: string;
  isOpenAmount?: boolean;
  amountInput?: string;
  onAmountChange?: (value: string) => void;
  splits: SplitRule[];
  recipientRoles?: string[];
  recipientBalances?: Record<string, bigint | null>;
  deltaStroops?: bigint[] | null;
  pulsing?: boolean;
  settled?: boolean;
  showQrToggle?: boolean;
  embedded?: boolean;
  className?: string;
}

export function WeirDiagram({
  muxedAddress,
  invoiceId,
  amountStroops,
  tokenSymbol = "XLM",
  isOpenAmount = false,
  amountInput = "",
  onAmountChange,
  splits,
  recipientRoles,
  recipientBalances,
  deltaStroops,
  pulsing = false,
  settled = false,
  showQrToggle = true,
  embedded = false,
  className,
}: WeirDiagramProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const qrWrapRef = useRef<HTMLDivElement>(null);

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

  const downloadQrSvg = () => {
    const svg = qrWrapRef.current?.querySelector("svg");
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `splitweir-invoice-${invoiceId !== undefined ? String(invoiceId) : "preview"}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const count = Math.max(1, splits.length);
  const svgHeight = count * RECIPIENT_CARD_HEIGHT + (count - 1) * RECIPIENT_CARD_GAP;
  const startY = svgHeight / 2;
  const streamDuration = pulsing ? 0.72 : settled ? 1.65 : 2.9;

  return (
    <div
      className={cn(
        "relative overflow-hidden",
        !embedded && "surface-stage rounded-3xl p-5 sm:p-6",
        className
      )}
    >
      <div
        aria-hidden="true"
        className="weir-dot-grid pointer-events-none absolute inset-0 opacity-60"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-teal-500/10 blur-3xl transition-opacity duration-500"
        style={{ opacity: pulsing ? 0.9 : 0.45 }}
      />

      <div className="relative z-10 mb-3 hidden items-center md:grid md:grid-cols-[minmax(0,228px)_1fr_minmax(0,276px)]">
        <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
          <span>Deposit in</span>
          {muxedAddress && <span className="text-teal-400/90">No memo</span>}
        </div>
        <div className="flex justify-center">
          <Tooltip content={`Soroban contract splits ${tokenSymbol} by basis points in 1 atomic tx.`}>
            <span className="cursor-help rounded-full bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-400">
              {pulsing ? "Routing live" : "Auto-split"}
            </span>
          </Tooltip>
        </div>
        <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
          <span>Recipients</span>
          <span>{tokenSymbol}</span>
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-1 items-center gap-4 md:grid-cols-[minmax(0,228px)_1fr_minmax(0,276px)] md:gap-0">
        <div className="relative flex flex-col gap-2">
          <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 md:hidden">
            <span>Deposit in</span>
            {muxedAddress && <span className="text-teal-400/90">No memo</span>}
          </div>
          <div className="surface-tile relative flex flex-col gap-3 rounded-2xl p-4">
            <span
              aria-hidden="true"
              className="absolute -right-2 top-1/2 hidden h-3.5 w-3.5 -translate-y-1/2 items-center justify-center rounded-full bg-teal-400/20 md:flex"
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full bg-teal-400",
                  pulsing && "animate-ping"
                )}
              />
            </span>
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
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/[0.06] text-zinc-300 transition-colors hover:bg-white/[0.12] hover:text-teal-300"
                >
                  <QrCode className="h-4 w-4" weight="duotone" />
                </button>
              )}
            </div>

            {isOpenAmount && onAmountChange ? (
              <div className="space-y-2.5">
                <div className="flex items-baseline gap-2">
                  <input
                    value={amountInput}
                    onChange={(e) => onAmountChange(e.target.value)}
                    aria-label={`Payment amount in ${tokenSymbol}`}
                    className="w-full min-w-0 bg-transparent font-mono text-3xl font-semibold tracking-tight text-white tabular-nums outline-none"
                    placeholder="10"
                  />
                  <span className="shrink-0 text-xs font-semibold tracking-wide text-zinc-400">
                    {tokenSymbol}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {QUICK_AMOUNTS.map((val) => {
                    const selected = amountInput.trim() === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onAmountChange(val)}
                        className={cn(
                          "flex-1 cursor-pointer rounded-md py-1 font-mono text-[10px] font-medium tabular-nums transition-colors",
                          selected
                            ? "bg-teal-500/20 text-teal-200"
                            : "bg-white/[0.045] text-zinc-400 hover:bg-white/[0.09] hover:text-zinc-100"
                        )}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-semibold tracking-tight text-white tabular-nums">
                  {amountStroops > 0n ? formatTokenAmount(amountStroops) : "0"}
                </span>
                <span className="text-xs font-semibold tracking-wide text-zinc-400">
                  {tokenSymbol}
                </span>
              </div>
            )}

            {muxedAddress && (
              <Tooltip
                align="left"
                content="Memo-free CAP-84 address encoding this contract + invoice ID. Click to copy."
                className="w-full"
              >
                <button
                  type="button"
                  onClick={copyW}
                  aria-label={`Copy muxed address ${muxedAddress}`}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-black/30 px-2.5 py-1.5 font-mono text-[11px] text-teal-300 transition-colors hover:bg-black/45"
                >
                  <span className="truncate">{shortAddr(muxedAddress, 8, 6)}</span>
                  {copied ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-teal-400" weight="bold" />
                  ) : (
                    <CopySimple className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  )}
                </button>
              </Tooltip>
            )}
          </div>
        </div>

        <div className="hidden md:block">
          <svg
            viewBox={`0 0 260 ${svgHeight}`}
            preserveAspectRatio="none"
            className="block h-full w-full overflow-visible"
            style={{ height: svgHeight }}
            aria-hidden="true"
          >
            <defs>
              {splits.map((_, idx) => {
                const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
                return (
                  <linearGradient
                    key={idx}
                    id={`weir-grad-${idx}`}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.95" />
                    <stop offset="45%" stopColor={color} stopOpacity="0.9" />
                    <stop offset="100%" stopColor={color} stopOpacity="1" />
                  </linearGradient>
                );
              })}
            </defs>

            {splits.map((s, idx) => {
              const targetY =
                idx * (RECIPIENT_CARD_HEIGHT + RECIPIENT_CARD_GAP) + RECIPIENT_CARD_HEIGHT / 2;
              const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
              const d = `M 0 ${startY} C 104 ${startY}, 156 ${targetY}, 260 ${targetY}`;
              const ratio = validBpsSum > 0 ? s.bps / validBpsSum : 1 / count;
              const strokeWidth = Math.max(1.75, Math.min(4.75, 1.5 + ratio * 4));

              return (
                <g key={idx}>
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeOpacity={pulsing ? 0.28 : 0.1}
                    strokeWidth={strokeWidth + 6}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={`url(#weir-grad-${idx})`}
                    strokeOpacity={pulsing || settled ? 0.52 : 0.28}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  <motion.path
                    d={d}
                    fill="none"
                    stroke={`url(#weir-grad-${idx})`}
                    strokeWidth={pulsing ? strokeWidth + 1.2 : strokeWidth}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    initial={{ pathLength: 0.18, pathOffset: 0, opacity: 0 }}
                    animate={{
                      pathOffset: [0, 1],
                      opacity: pulsing ? [0, 1, 1, 0] : [0, 0.85, 0.85, 0],
                    }}
                    transition={{
                      duration: streamDuration,
                      repeat: Infinity,
                      ease: "linear",
                      delay: idx * 0.22,
                    }}
                  />
                  <motion.path
                    d={d}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity={pulsing ? 0.9 : 0.55}
                    strokeWidth={Math.max(1.2, strokeWidth * 0.45)}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    initial={{ pathLength: 0.06, pathOffset: 0, opacity: 0 }}
                    animate={{
                      pathOffset: [0, 1],
                      opacity: pulsing ? [0, 1, 0] : [0, 0.7, 0],
                    }}
                    transition={{
                      duration: streamDuration,
                      repeat: Infinity,
                      ease: "linear",
                      delay: idx * 0.22 + streamDuration * 0.48,
                    }}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="flex justify-center md:hidden">
          <FlowChevronDownIcon className={cn(pulsing && "animate-pulse")} />
        </div>

        <div className="relative flex flex-col gap-2">
          <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 md:hidden">
            <span>Recipients</span>
            <span>{tokenSymbol}</span>
          </div>
          <div className="flex flex-col gap-[10px]">
            {splits.map((s, idx) => {
              const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
              const isValidG = Boolean(s.recipient && s.recipient.startsWith("G"));
              const isContract = Boolean(s.recipient && s.recipient.startsWith("C"));
              const isValidAddr = isValidG || isContract;
              const explorerHref = isContract
                ? EXPLORER_CONTRACT_URL(s.recipient)
                : EXPLORER_ACCOUNT_URL(s.recipient);
              const recipientLabel = isValidAddr
                ? shortAddr(s.recipient, 5, 4)
                : `Channel ${idx + 1}`;
              const role = s.role?.trim() || recipientRoles?.[idx]?.trim();
              const liveBal =
                isValidAddr && recipientBalances ? recipientBalances[s.recipient] : undefined;
              const delta = deltaStroops?.[idx] ?? 0n;

              return (
                <motion.div
                  key={`${idx}-${s.recipient}`}
                  layout
                  className={cn(
                    "surface-tile relative flex h-[68px] items-center justify-between gap-3 rounded-xl px-3.5 transition-transform duration-200",
                    delta > 0n && "shadow-[inset_0_0_0_1px_rgba(45,212,191,0.45),0_12px_30px_-10px_rgba(20,184,166,0.35)]"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-1.5 top-1/2 hidden h-2.5 w-2.5 -translate-y-1/2 rounded-full md:block"
                    style={{
                      backgroundColor: color,
                      boxShadow: `0 0 12px ${color}`,
                    }}
                  />
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full md:hidden"
                      style={{ backgroundColor: color }}
                    />
                    <div className="min-w-0 leading-tight">
                      <div className="flex items-center gap-1.5 truncate">
                        {role ? (
                          <>
                            <span className="truncate text-xs font-medium text-zinc-100">
                              {role}
                            </span>
                            {isContract && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-sky-300">
                                <ContractPrismIcon className="h-2.5 w-2.5" />
                                Contract
                              </span>
                            )}
                            {isValidAddr &&
                              (muxedAddress ? (
                                <a
                                  href={explorerHref}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="shrink-0 font-mono text-[10px] text-zinc-500 transition-colors hover:text-teal-300"
                                >
                                  {shortAddr(s.recipient, 4, 3)}
                                </a>
                              ) : (
                                <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                                  {shortAddr(s.recipient, 4, 3)}
                                </span>
                              ))}
                          </>
                        ) : (
                          <div className="flex items-center gap-1.5 truncate font-mono text-xs text-zinc-200">
                            {isContract && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-sky-500/15 px-1.5 py-0.5 font-sans text-[9px] font-medium uppercase tracking-wide text-sky-300">
                                <ContractPrismIcon className="h-2.5 w-2.5" />
                                Contract
                              </span>
                            )}
                            {muxedAddress && isValidAddr ? (
                              <a
                                href={explorerHref}
                                target="_blank"
                                rel="noreferrer"
                                className="truncate transition-colors hover:text-teal-300"
                              >
                                {recipientLabel}
                              </a>
                            ) : (
                              <span className="truncate">{recipientLabel}</span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-zinc-500 tabular-nums">
                        <span className="text-zinc-400">{bpsToPercent(s.bps)}</span>
                        {idx === 0 && (
                          <Tooltip
                            align="center"
                            content="Receives any 1-stroop rounding remainder so zero dust stays in the contract."
                          >
                            <span
                              tabIndex={0}
                              className="cursor-help rounded bg-teal-400/10 px-1.5 py-0.5 font-sans text-[9px] font-medium text-teal-300/90"
                            >
                              primary
                            </span>
                          </Tooltip>
                        )}
                        {liveBal !== undefined && liveBal !== null && (
                          <Tooltip
                            align="center"
                            content={`Exact balance: ${formatTokenAmount(liveBal)} ${tokenSymbol}`}
                          >
                            <span className="cursor-help text-zinc-500">
                              {formatCompactBalance(liveBal)} bal
                            </span>
                          </Tooltip>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end leading-tight">
                    <span className="font-mono text-sm font-semibold text-white tabular-nums">
                      {amountStroops > 0n && validBpsSum === 10_000
                        ? formatTokenAmount(shares[idx])
                        : "—"}
                    </span>
                    <AnimatePresence>
                      {delta > 0n && (
                        <motion.span
                          initial={{ opacity: 0, y: 4, scale: 0.9 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ type: "spring", stiffness: 420, damping: 28 }}
                          className="mt-0.5 rounded-full bg-teal-400/18 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-200 tabular-nums"
                        >
                          +{formatTokenAmount(delta)}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {qrOpen && muxedAddress && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="relative z-10 overflow-hidden"
          >
            <div className="mt-5 flex flex-col items-start gap-4 rounded-2xl bg-black/30 p-4 sm:flex-row sm:items-center">
              <div ref={qrWrapRef} className="rounded-xl bg-white p-2 shadow-lg shadow-black/40">
                <QRCodeSVG value={muxedAddress} size={96} />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-xs font-medium text-zinc-200">
                  CAP-84 deposit address · no memo
                </div>
                <p className="break-all font-mono text-[11px] leading-relaxed text-zinc-400">
                  {muxedAddress}
                </p>
                <button
                  type="button"
                  onClick={downloadQrSvg}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.12] hover:text-teal-300"
                >
                  <DownloadSimple className="h-3.5 w-3.5" weight="bold" />
                  Download SVG
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
