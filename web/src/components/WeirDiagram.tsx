import { useEffect, useRef, useState } from "react";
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
const RECIPIENT_CARD_HEIGHT = 72;
const RECIPIENT_CARD_GAP = 12;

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
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [bridgeW, setBridgeW] = useState(260);
  const bridgeRef = useRef<HTMLDivElement>(null);
  const qrWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = bridgeRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 40) setBridgeW(next);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
  const junctionX = Math.max(36, Math.round(bridgeW * 0.2));
  const spanX = Math.max(1, bridgeW - junctionX);
  const cp1x = junctionX + spanX * 0.44;
  const cp2x = junctionX + spanX * 0.56;
  const orbDur = pulsing ? 0.72 : settled ? 1.55 : 2.6;
  const beamDur = pulsing ? 0.8 : settled ? 1.8 : 3.1;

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
        className="pointer-events-none absolute left-1/4 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500/12 blur-3xl transition-opacity duration-500"
        style={{ opacity: pulsing ? 0.95 : 0.42 }}
      />

      <div className="relative z-10 grid grid-cols-1 items-center gap-4 md:grid-cols-[minmax(0,236px)_1fr_minmax(0,280px)] md:gap-0">
        <div className="relative flex flex-col gap-3 rounded-2xl bg-gradient-to-b from-[#1a2130] to-[#121722] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_18px_40px_-14px_rgba(0,0,0,0.72)]">
          <span
            aria-hidden="true"
            className="absolute -right-[7px] top-1/2 z-20 hidden h-3.5 w-3.5 -translate-y-1/2 items-center justify-center rounded-full bg-[#1d2433] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.1)] md:flex"
          >
            <span
              className="h-1.5 w-1.5 rounded-full bg-teal-400"
              style={{ boxShadow: "0 0 8px #2dd4bf" }}
            />
          </span>

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Waves className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
              {invoiceId !== undefined ? `Memo-free #${String(invoiceId)}` : "Preview"}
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
                          ? "bg-teal-500/22 text-teal-200"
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
              content="CAP-84 address encoding this contract + invoice ID. Click to copy."
              className="w-full"
            >
              <button
                type="button"
                onClick={copyW}
                aria-label={`Copy muxed address ${muxedAddress}`}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-black/35 px-2.5 py-1.5 font-mono text-[11px] text-teal-300 transition-colors hover:bg-black/50"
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

        <div ref={bridgeRef} className="hidden md:block">
          <svg
            width="100%"
            height={svgHeight}
            viewBox={`0 0 ${bridgeW} ${svgHeight}`}
            className="block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <filter id="weir-cable-glow" x="-30%" y="-60%" width="160%" height="220%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="weir-cable-shadow" x="-20%" y="-60%" width="140%" height="240%">
                <feGaussianBlur stdDeviation="2.6" />
              </filter>
              <radialGradient id="weir-hub-shell" cx="35%" cy="30%" r="75%">
                <stop offset="0%" stopColor="#323d54" />
                <stop offset="60%" stopColor="#1b2231" />
                <stop offset="100%" stopColor="#0f131d" />
              </radialGradient>
              <radialGradient id="weir-hub-core" cx="40%" cy="35%" r="70%">
                <stop offset="0%" stopColor="#99f6e4" />
                <stop offset="55%" stopColor="#14b8a6" />
                <stop offset="100%" stopColor="#0f766e" />
              </radialGradient>
              {splits.map((_, idx) => {
                const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
                return (
                  <g key={idx}>
                    <linearGradient
                      id={`weir-optic-${idx}`}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="0%"
                    >
                      <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.95" />
                      <stop offset="35%" stopColor={color} stopOpacity="0.92" />
                      <stop offset="100%" stopColor={color} stopOpacity="1" />
                    </linearGradient>
                    <radialGradient id={`weir-orb-${idx}`} cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                      <stop offset="38%" stopColor={color} stopOpacity="0.95" />
                      <stop offset="100%" stopColor={color} stopOpacity="0" />
                    </radialGradient>
                  </g>
                );
              })}
            </defs>

            <g>
              <path
                d={`M 0 ${startY + 5} L ${junctionX} ${startY + 5}`}
                fill="none"
                stroke="#000000"
                strokeOpacity="0.55"
                strokeWidth="12"
                filter="url(#weir-cable-shadow)"
              />
              <path
                d={`M 0 ${startY} L ${junctionX} ${startY}`}
                fill="none"
                stroke="#141a26"
                strokeWidth="11"
                strokeLinecap="round"
              />
              <path
                d={`M 0 ${startY - 2} L ${junctionX} ${startY - 2}`}
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <path
                d={`M 0 ${startY} L ${junctionX} ${startY}`}
                fill="none"
                stroke="#14b8a6"
                strokeOpacity={pulsing ? 0.95 : 0.65}
                strokeWidth="3.2"
                strokeLinecap="round"
                filter="url(#weir-cable-glow)"
              />
            </g>

            {splits.map((s, idx) => {
              const targetY =
                idx * (RECIPIENT_CARD_HEIGHT + RECIPIENT_CARD_GAP) + RECIPIENT_CARD_HEIGHT / 2;
              const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
              const ratio = validBpsSum > 0 ? s.bps / validBpsSum : 1 / count;
              const casingW = Math.max(7.5, Math.min(11.5, 6.5 + ratio * 6));
              const coreW = Math.max(2, Math.min(4.2, 1.8 + ratio * 3));
              const branchD = `M ${junctionX} ${startY} C ${cp1x} ${startY}, ${cp2x} ${targetY}, ${bridgeW} ${targetY}`;
              const fullD = `M 0 ${startY} L ${junctionX} ${startY} C ${cp1x} ${startY}, ${cp2x} ${targetY}, ${bridgeW} ${targetY}`;
              const isDimmed = hoveredIdx !== null && hoveredIdx !== idx;
              const isHighlighted = hoveredIdx === idx;
              const orbRadius = Math.max(5.5, Math.min(8.5, 5 + ratio * 3.5));

              return (
                <g
                  key={idx}
                  style={{
                    opacity: isDimmed ? 0.28 : 1,
                    transition: "opacity 220ms ease",
                  }}
                >
                  <path
                    d={branchD}
                    fill="none"
                    stroke="#000000"
                    strokeOpacity="0.52"
                    strokeWidth={casingW + 2}
                    strokeLinecap="round"
                    transform="translate(0, 5)"
                    filter="url(#weir-cable-shadow)"
                  />
                  <path
                    d={branchD}
                    fill="none"
                    stroke="#131925"
                    strokeWidth={casingW}
                    strokeLinecap="round"
                  />
                  <path
                    d={branchD}
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                    transform="translate(0, -1.8)"
                  />
                  <path
                    d={branchD}
                    fill="none"
                    stroke={`url(#weir-optic-${idx})`}
                    strokeOpacity={isHighlighted || pulsing ? 0.92 : settled ? 0.62 : 0.42}
                    strokeWidth={isHighlighted ? coreW + 1 : coreW}
                    strokeLinecap="round"
                  />

                  <motion.path
                    d={branchD}
                    fill="none"
                    stroke={`url(#weir-optic-${idx})`}
                    strokeWidth={isHighlighted || pulsing ? coreW + 1.8 : coreW + 0.6}
                    strokeLinecap="round"
                    filter="url(#weir-cable-glow)"
                    initial={{ pathLength: 0.22, pathOffset: 0, opacity: 0 }}
                    animate={{
                      pathOffset: [0, 1],
                      opacity: pulsing || isHighlighted ? [0, 1, 1, 0] : [0, 0.72, 0.72, 0],
                    }}
                    transition={{
                      duration: beamDur,
                      repeat: Infinity,
                      ease: "linear",
                      delay: idx * 0.28,
                    }}
                  />

                  <circle r={orbRadius} fill={`url(#weir-orb-${idx})`} opacity={isHighlighted || pulsing ? 1 : 0.88}>
                    <animateMotion
                      path={fullD}
                      dur={`${orbDur}s`}
                      begin={`${(idx * 0.34).toFixed(2)}s`}
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle r={orbRadius * 0.72} fill={`url(#weir-orb-${idx})`} opacity={isHighlighted || pulsing ? 0.95 : 0.55}>
                    <animateMotion
                      path={fullD}
                      dur={`${orbDur}s`}
                      begin={`${(idx * 0.34 + orbDur * 0.5).toFixed(2)}s`}
                      repeatCount="indefinite"
                    />
                  </circle>

                  <circle
                    cx={bridgeW}
                    cy={targetY}
                    r="2.4"
                    fill={color}
                    opacity={isHighlighted || pulsing ? 1 : 0.75}
                  />
                </g>
              );
            })}

            <g transform={`translate(${junctionX}, ${startY})`}>
              <circle r="15" fill="#000000" fillOpacity="0.45" transform="translate(0, 4)" filter="url(#weir-cable-shadow)" />
              <circle r="12.5" fill="url(#weir-hub-shell)" />
              <circle r="12.5" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
              <circle r="6.5" fill="#0d111a" />
              <motion.circle
                r="4.2"
                fill="url(#weir-hub-core)"
                filter="url(#weir-cable-glow)"
                animate={{
                  scale: pulsing ? [1, 1.32, 1] : [1, 1.12, 1],
                  opacity: pulsing ? [0.85, 1, 0.85] : [0.78, 0.96, 0.78],
                }}
                transition={{
                  duration: pulsing ? 0.65 : 2.4,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              />
            </g>
          </svg>
        </div>

        <div className="flex justify-center md:hidden">
          <FlowChevronDownIcon className={cn(pulsing && "animate-pulse")} />
        </div>

        <div className="relative flex flex-col gap-[12px]">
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
            const isHovered = hoveredIdx === idx;

            return (
              <motion.div
                key={`${idx}-${s.recipient}`}
                layout
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={cn(
                  "relative flex h-[72px] items-center justify-between gap-3 rounded-2xl bg-gradient-to-b from-[#1a2130] to-[#121722] px-4 transition-all duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_28px_-12px_rgba(0,0,0,0.65)]",
                  (isHovered || delta > 0n) &&
                    "shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_16px_34px_-12px_rgba(0,0,0,0.75)] translate-x-0.5"
                )}
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[7px] top-1/2 z-20 hidden h-3.5 w-3.5 -translate-y-1/2 items-center justify-center rounded-full bg-[#1d2433] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.1)] md:flex"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full transition-transform duration-200"
                    style={{
                      backgroundColor: color,
                      boxShadow: `0 0 ${isHovered || pulsing ? "10px" : "6px"} ${color}`,
                      transform: isHovered ? "scale(1.25)" : "scale(1)",
                    }}
                  />
                </span>

                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full md:hidden"
                    style={{ backgroundColor: color }}
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1.5 truncate">
                      {role ? (
                        <span className="truncate text-[13px] font-medium text-zinc-100">
                          {role}
                        </span>
                      ) : (
                        <span className="truncate font-mono text-xs text-zinc-200">
                          {recipientLabel}
                        </span>
                      )}
                      {isContract && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-sky-300">
                          <ContractPrismIcon className="h-2.5 w-2.5" />
                          Contract
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-zinc-500 tabular-nums">
                      <Tooltip
                        align="left"
                        content={
                          idx === 0
                            ? `${bpsToPercent(s.bps)} share · Primary (receives any 1-stroop rounding remainder)`
                            : `${bpsToPercent(s.bps)} share`
                        }
                      >
                        <span
                          className="cursor-help rounded px-1 py-0.5 font-medium"
                          style={{
                            backgroundColor: `${color}1f`,
                            color,
                          }}
                        >
                          {bpsToPercent(s.bps)}
                        </span>
                      </Tooltip>
                      {role &&
                        isValidAddr &&
                        (muxedAddress ? (
                          <a
                            href={explorerHref}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate transition-colors hover:text-teal-300"
                          >
                            {shortAddr(s.recipient, 4, 3)}
                          </a>
                        ) : (
                          <span className="truncate">{shortAddr(s.recipient, 4, 3)}</span>
                        ))}
                      {liveBal !== undefined && liveBal !== null && (
                        <Tooltip
                          align="center"
                          content={`Live balance: ${formatTokenAmount(liveBal)} ${tokenSymbol}`}
                        >
                          <span className="hidden cursor-help text-zinc-500 sm:inline">
                            {formatCompactBalance(liveBal)}
                          </span>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end leading-tight">
                  <div className="flex items-baseline gap-1">
                    <span className="font-mono text-base font-semibold text-white tabular-nums">
                      {amountStroops > 0n && validBpsSum === 10_000
                        ? formatTokenAmount(shares[idx])
                        : "—"}
                    </span>
                    <span className="text-[10px] font-medium text-zinc-500">
                      {tokenSymbol}
                    </span>
                  </div>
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
