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
import { Tooltip } from "./ui/Primitives";

const CHANNEL_COLORS = [
  "#14b8a6",
  "#38bdf8",
  "#f59e0b",
  "#a78bfa",
  "#fb7185",
  "#34d399",
];

const RECIPIENT_CARD_HEIGHT = 64;
const RECIPIENT_CARD_GAP = 10;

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
  className,
}: WeirDiagramProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const qrWrapRef = useRef<HTMLDivElement>(null);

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
  const svgHeight = count * RECIPIENT_CARD_HEIGHT + (count - 1) * RECIPIENT_CARD_GAP;
  const startY = svgHeight / 2;

  return (
    <div className={cn("relative rounded-2xl bg-surface p-5 ring-1 ring-white/[0.06] sm:p-6", className)}>
      <div className="mb-3 hidden items-center md:grid md:grid-cols-[minmax(0,224px)_1fr_minmax(0,268px)]">
        <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
          <span>Deposit in</span>
          {muxedAddress && <span className="text-teal-400/80">No memo</span>}
        </div>
        <div className="flex justify-center">
          <Tooltip content={`Soroban contract splits ${tokenSymbol} by basis points in 1 tx.`}>
            <span className="cursor-help text-[10px] font-medium uppercase tracking-wider text-zinc-500 underline decoration-dotted decoration-zinc-700 underline-offset-2">
              Auto-split
            </span>
          </Tooltip>
        </div>
        <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
          <span>Recipients</span>
          <span>{tokenSymbol}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[minmax(0,224px)_1fr_minmax(0,268px)] md:gap-0">
        <div className="relative z-10 flex flex-col gap-2">
          <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500 md:hidden">
            <span>Deposit in</span>
            {muxedAddress && <span className="text-teal-400/80">No memo</span>}
          </div>
          <div className="relative flex flex-col gap-3 rounded-2xl bg-raised p-4 ring-1 ring-white/[0.08]">
            <span
              aria-hidden="true"
              className="absolute -right-1.5 top-1/2 hidden h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-teal-400 ring-2 ring-surface md:block"
            />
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
                  aria-label={`Payment amount in ${tokenSymbol}`}
                  className="w-full min-w-0 bg-transparent font-mono text-3xl font-semibold tracking-tight text-white tabular-nums outline-none"
                  placeholder="10"
                />
                <span className="shrink-0 text-xs font-semibold tracking-wide text-zinc-400">
                  {tokenSymbol}
                </span>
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
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-black/30 px-2.5 py-1.5 font-mono text-[11px] text-teal-300 transition-colors hover:bg-black/50"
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
            viewBox={`0 0 240 ${svgHeight}`}
            preserveAspectRatio="none"
            className="block h-full w-full overflow-visible"
            style={{ height: svgHeight }}
            aria-hidden="true"
          >
            {splits.map((s, idx) => {
              const targetY =
                idx * (RECIPIENT_CARD_HEIGHT + RECIPIENT_CARD_GAP) + RECIPIENT_CARD_HEIGHT / 2;
              const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
              const d = `M 0 ${startY} C 96 ${startY}, 144 ${targetY}, 240 ${targetY}`;
              const ratio = validBpsSum > 0 ? s.bps / validBpsSum : 1 / count;
              const strokeWidth = Math.max(1.75, Math.min(5, 1.5 + ratio * 4.2));

              return (
                <g key={idx}>
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeOpacity={pulsing || settled ? 0.55 : 0.28}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  {(pulsing || settled) && (
                    <motion.path
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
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
                </g>
              );
            })}
          </svg>
        </div>

        <div className="flex flex-col gap-2.5 md:hidden">
          <div className="mx-auto h-4 w-px bg-gradient-to-b from-teal-500/60 to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col gap-2">
          <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500 md:hidden">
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
                  className="relative flex h-[64px] items-center justify-between gap-3 rounded-xl bg-raised px-3.5 ring-1 ring-white/[0.06]"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-1.5 top-1/2 hidden h-2.5 w-2.5 -translate-y-1/2 rounded-full ring-2 ring-surface md:block"
                    style={{ backgroundColor: color }}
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
                              <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-sky-300">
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
                              <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 font-sans text-[9px] font-medium uppercase tracking-wide text-sky-300">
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
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[10px] text-zinc-500 tabular-nums">
                        <span>{bpsToPercent(s.bps)}</span>
                        {idx === 0 && (
                          <>
                            <span>·</span>
                            <Tooltip
                              align="center"
                              content="Receives any 1-stroop rounding remainder so zero dust stays in the contract."
                            >
                              <span
                                tabIndex={0}
                                className="cursor-help underline decoration-dotted decoration-zinc-600 underline-offset-2"
                              >
                                primary
                              </span>
                            </Tooltip>
                          </>
                        )}
                        {liveBal !== undefined && liveBal !== null && (
                          <>
                            <span>·</span>
                            <span className="text-zinc-400">
                              {formatTokenAmount(liveBal)} bal
                            </span>
                          </>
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
                          initial={{ opacity: 0, y: 4, scale: 0.92 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18 }}
                          className="mt-0.5 rounded-full bg-teal-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-teal-300 tabular-nums"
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
            className="overflow-hidden"
          >
            <div className="mt-5 flex flex-col items-start gap-4 rounded-xl bg-black/30 p-4 sm:flex-row sm:items-center">
              <div ref={qrWrapRef} className="rounded-xl bg-white p-2">
                <QRCodeSVG value={muxedAddress} size={96} />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-xs font-medium text-zinc-300">
                  CAP-84 deposit address · no memo
                </div>
                <p className="break-all font-mono text-[11px] leading-relaxed text-zinc-400">
                  {muxedAddress}
                </p>
                <button
                  type="button"
                  onClick={downloadQrSvg}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-zinc-200 ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.12] hover:text-teal-300"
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
