import { useEffect, useMemo, useRef, useState } from "react";
import {
  EXPLORER_ACCOUNT_URL,
  EXPLORER_CONTRACT_URL,
  formatTokenAmount,
  getTokenInfo,
  shortAddr,
} from "../lib/config";
import { computePayoutFlow } from "../lib/flow";
import { cn } from "../lib/cn";
import type { InvoiceRecord } from "../lib/stellar";
import { ContractPrismIcon, SplitFlowIcon } from "./ui/Icons";

const FLOW_COLORS = ["#14b8a6", "#38bdf8", "#f59e0b", "#a78bfa", "#fb7185", "#34d399"];
const NODE_H = 54;
const NODE_GAP = 10;
const MAX_SPAN = 36;
const MIN_SPAN = 10;

type HoverState =
  | { kind: "invoice"; id: string }
  | { kind: "recipient"; address: string }
  | null;

interface PayoutFlowGraphProps {
  invoices: InvoiceRecord[];
  onOpenInvoice: (invoiceId: bigint) => void;
}

function distributeSpan(
  weights: bigint[],
  totalWeight: bigint,
  centerY: number,
  span: number
): Array<[number, number]> {
  if (weights.length === 0 || totalWeight <= 0n) return [];
  const raw = weights.map((w) => Math.max(2, (Number((w * 10_000n) / totalWeight) / 10_000) * span));
  const rawSum = raw.reduce((a, b) => a + b, 0);
  const scale = rawSum > 0 ? span / rawSum : 1;
  let cursor = centerY - span / 2;
  return raw.map((h) => {
    const seg = h * scale;
    const range: [number, number] = [cursor, cursor + seg];
    cursor += seg;
    return range;
  });
}

export function PayoutFlowGraph({ invoices, onOpenInvoice }: PayoutFlowGraphProps) {
  const [selectedTokenId, setSelectedTokenId] = useState<string | undefined>(undefined);
  const [hovered, setHovered] = useState<HoverState>(null);
  const [bridgeW, setBridgeW] = useState(280);
  const bridgeRef = useRef<HTMLDivElement>(null);

  const flow = useMemo(
    () => computePayoutFlow(invoices, selectedTokenId),
    [invoices, selectedTokenId]
  );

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
  }, [flow.sources.length, flow.recipients.length]);

  const geometry = useMemo(() => {
    const { sources, recipients, links } = flow;
    const leftTotalH = sources.length * NODE_H + Math.max(0, sources.length - 1) * NODE_GAP;
    const rightTotalH = recipients.length * NODE_H + Math.max(0, recipients.length - 1) * NODE_GAP;
    const svgHeight = Math.max(leftTotalH, rightTotalH);
    const leftOffsetY = (svgHeight - leftTotalH) / 2;
    const rightOffsetY = (svgHeight - rightTotalH) / 2;

    const srcIdxById = new Map(sources.map((s, i) => [String(s.id), i]));
    const recIdxByAddr = new Map(recipients.map((r, i) => [r.address, i]));
    const recColorByAddr = new Map(
      recipients.map((r, i) => [r.address, FLOW_COLORS[i % FLOW_COLORS.length]])
    );

    const maxSrc = sources.reduce((m, s) => (s.totalPaid > m ? s.totalPaid : m), 1n);
    const maxRec = recipients.reduce((m, r) => (r.totalStroops > m ? r.totalStroops : m), 1n);

    const srcSpans = sources.map((s) =>
      Math.max(
        MIN_SPAN,
        Math.min(MAX_SPAN, (Number((s.totalPaid * 1000n) / maxSrc) / 1000) * MAX_SPAN)
      )
    );
    const recSpans = recipients.map((r) =>
      Math.max(
        MIN_SPAN,
        Math.min(MAX_SPAN, (Number((r.totalStroops * 1000n) / maxRec) / 1000) * MAX_SPAN)
      )
    );

    const srcRanges = new Map<string, [number, number]>();
    sources.forEach((s, srcIdx) => {
      const outgoing = links
        .filter((l) => l.invoiceId === s.id)
        .sort((a, b) => (recIdxByAddr.get(a.recipient) ?? 0) - (recIdxByAddr.get(b.recipient) ?? 0));
      const total = outgoing.reduce((acc, l) => acc + l.stroops, 0n);
      const centerY = leftOffsetY + srcIdx * (NODE_H + NODE_GAP) + NODE_H / 2;
      const dist = distributeSpan(
        outgoing.map((l) => l.stroops),
        total,
        centerY,
        srcSpans[srcIdx]
      );
      outgoing.forEach((l, i) => {
        srcRanges.set(`${String(l.invoiceId)}:${l.recipient}`, dist[i]);
      });
    });

    const recRanges = new Map<string, [number, number]>();
    recipients.forEach((r, recIdx) => {
      const incoming = links
        .filter((l) => l.recipient === r.address)
        .sort(
          (a, b) =>
            (srcIdxById.get(String(a.invoiceId)) ?? 0) - (srcIdxById.get(String(b.invoiceId)) ?? 0)
        );
      const total = incoming.reduce((acc, l) => acc + l.stroops, 0n);
      const centerY = rightOffsetY + recIdx * (NODE_H + NODE_GAP) + NODE_H / 2;
      const dist = distributeSpan(
        incoming.map((l) => l.stroops),
        total,
        centerY,
        recSpans[recIdx]
      );
      incoming.forEach((l, i) => {
        recRanges.set(`${String(l.invoiceId)}:${l.recipient}`, dist[i]);
      });
    });

    const ribbons = links.map((l) => {
      const key = `${String(l.invoiceId)}:${l.recipient}`;
      const [y0Top, y0Bot] = srcRanges.get(key) ?? [0, 0];
      const [y1Top, y1Bot] = recRanges.get(key) ?? [0, 0];
      return {
        key,
        invoiceId: String(l.invoiceId),
        recipient: l.recipient,
        stroops: l.stroops,
        color: recColorByAddr.get(l.recipient) ?? FLOW_COLORS[0],
        y0Top,
        y0Bot,
        y1Top,
        y1Bot,
      };
    });

    return { svgHeight, ribbons, recColorByAddr };
  }, [flow]);

  if (flow.sources.length === 0 || flow.totalVolume === 0n || !flow.tokenId) {
    return null;
  }

  const tokenSymbol = getTokenInfo(flow.tokenId).symbol;
  const cp1 = bridgeW * 0.44;
  const cp2 = bridgeW * 0.56;

  const linkForPair = (invoiceId: string, address: string): bigint | null => {
    const match = flow.links.find(
      (l) => String(l.invoiceId) === invoiceId && l.recipient === address
    );
    return match ? match.stroops : null;
  };

  const activeRecColor =
    hovered?.kind === "recipient"
      ? geometry.recColorByAddr.get(hovered.address) ?? FLOW_COLORS[0]
      : null;

  return (
    <section className="surface-stage rounded-2xl p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <SplitFlowIcon className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-medium text-zinc-100">Payout flow</h2>
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
            Invoices → recipients · {formatTokenAmount(flow.totalVolume)} {tokenSymbol} routed
          </p>
        </div>

        {flow.availableTokenIds.length > 1 ? (
          <div className="flex items-center gap-1 rounded-full bg-black/25 p-0.5">
            {flow.availableTokenIds.map((tid) => {
              const active = tid === flow.tokenId;
              return (
                <button
                  key={tid}
                  type="button"
                  onClick={() => setSelectedTokenId(tid)}
                  className={cn(
                    "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
                    active ? "bg-white/[0.12] text-white" : "text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  {getTokenInfo(tid).symbol}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="hidden text-[11px] text-zinc-500 md:inline">Hover any row to trace</span>
        )}
      </div>

      <div className="hidden items-center md:grid md:grid-cols-[minmax(0,224px)_1fr_minmax(0,248px)]">
        <div className="flex flex-col gap-[10px]">
          {flow.sources.map((src) => {
            const srcKey = String(src.id);
            const isSelfHovered = hovered?.kind === "invoice" && hovered.id === srcKey;
            const sharedStroops =
              hovered?.kind === "recipient" ? linkForPair(srcKey, hovered.address) : null;
            const isDimmed =
              hovered !== null &&
              !isSelfHovered &&
              !(hovered.kind === "recipient" && sharedStroops !== null);

            return (
              <button
                key={srcKey}
                type="button"
                onClick={() => onOpenInvoice(src.id)}
                onMouseEnter={() => setHovered({ kind: "invoice", id: srcKey })}
                onMouseLeave={() => setHovered(null)}
                className={cn(
                  "surface-tile flex h-[54px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl bg-[#141923] px-3 text-left transition-all duration-150 hover:bg-[#19202e]",
                  isDimmed && "opacity-35"
                )}
              >
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-xs font-medium text-zinc-100">{src.label}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-zinc-500 tabular-nums">
                    #{srcKey}
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 font-mono text-xs font-semibold tabular-nums",
                    sharedStroops !== null ? "" : "text-zinc-200"
                  )}
                  style={
                    sharedStroops !== null && activeRecColor
                      ? { color: activeRecColor }
                      : undefined
                  }
                >
                  {sharedStroops !== null
                    ? `+${formatTokenAmount(sharedStroops)}`
                    : formatTokenAmount(src.totalPaid)}
                </span>
              </button>
            );
          })}
        </div>

        <div ref={bridgeRef} className="min-w-0">
          <svg
            width="100%"
            height={geometry.svgHeight}
            viewBox={`0 0 ${bridgeW} ${geometry.svgHeight}`}
            className="block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              {geometry.ribbons.map((r, i) => (
                <linearGradient
                  key={r.key}
                  id={`sankey-grad-${i}`}
                  x1="0"
                  y1="0"
                  x2={bridgeW}
                  y2="0"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="rgba(148,163,184,0.45)" />
                  <stop offset="100%" stopColor={r.color} />
                </linearGradient>
              ))}
            </defs>

            {geometry.ribbons.map((r, i) => {
              const d = `M 0 ${r.y0Top} C ${cp1} ${r.y0Top}, ${cp2} ${r.y1Top}, ${bridgeW} ${r.y1Top} L ${bridgeW} ${r.y1Bot} C ${cp2} ${r.y1Bot}, ${cp1} ${r.y0Bot}, 0 ${r.y0Bot} Z`;
              const isMatch =
                (hovered?.kind === "invoice" && hovered.id === r.invoiceId) ||
                (hovered?.kind === "recipient" && hovered.address === r.recipient);
              const fillOpacity = hovered === null ? 0.26 : isMatch ? 0.62 : 0.06;

              return (
                <path
                  key={r.key}
                  d={d}
                  fill={`url(#sankey-grad-${i})`}
                  fillOpacity={fillOpacity}
                  stroke={isMatch ? r.color : "none"}
                  strokeOpacity={isMatch ? 0.45 : 0}
                  strokeWidth={isMatch ? 0.8 : 0}
                  style={{ transition: "fill-opacity 180ms ease, stroke-opacity 180ms ease" }}
                />
              );
            })}
          </svg>
        </div>

        <div className="flex flex-col gap-[10px]">
          {flow.recipients.map((rec, idx) => {
            const color = FLOW_COLORS[idx % FLOW_COLORS.length];
            const href = rec.isContract
              ? EXPLORER_CONTRACT_URL(rec.address)
              : EXPLORER_ACCOUNT_URL(rec.address);
            const isSelfHovered = hovered?.kind === "recipient" && hovered.address === rec.address;
            const sharedStroops =
              hovered?.kind === "invoice" ? linkForPair(hovered.id, rec.address) : null;
            const isDimmed =
              hovered !== null &&
              !isSelfHovered &&
              !(hovered.kind === "invoice" && sharedStroops !== null);

            return (
              <a
                key={rec.address}
                href={href}
                target="_blank"
                rel="noreferrer"
                onMouseEnter={() => setHovered({ kind: "recipient", address: rec.address })}
                onMouseLeave={() => setHovered(null)}
                className={cn(
                  "surface-tile flex h-[54px] w-full items-center justify-between gap-2 rounded-xl bg-[#141923] px-3 transition-all duration-150 hover:bg-[#19202e]",
                  isDimmed && "opacity-35"
                )}
              >
                <div className="min-w-0 leading-tight">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-zinc-100">
                      {rec.role || shortAddr(rec.address, 5, 4)}
                    </span>
                    {rec.isContract && (
                      <ContractPrismIcon className="h-3 w-3 shrink-0 text-sky-300" />
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span
                      style={{ backgroundColor: `${color}18`, color }}
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
                    >
                      {rec.sharePct.toFixed(0)}%
                    </span>
                    <span className="truncate font-mono text-[10px] text-zinc-500">
                      {shortAddr(rec.address, 4, 3)}
                    </span>
                  </div>
                </div>
                <span
                  className="shrink-0 font-mono text-xs font-semibold tabular-nums"
                  style={sharedStroops !== null ? { color } : undefined}
                >
                  {sharedStroops !== null
                    ? `+${formatTokenAmount(sharedStroops)}`
                    : `${formatTokenAmount(rec.totalStroops)} ${tokenSymbol}`}
                </span>
              </a>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 md:hidden">
        {flow.recipients.map((rec, idx) => {
          const color = FLOW_COLORS[idx % FLOW_COLORS.length];
          return (
            <div key={rec.address} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 font-medium text-zinc-100">
                  <span className="truncate">{rec.role || shortAddr(rec.address, 5, 4)}</span>
                  {rec.isContract && (
                    <ContractPrismIcon className="h-3 w-3 shrink-0 text-sky-300" />
                  )}
                </span>
                <span className="shrink-0 font-mono text-zinc-200 tabular-nums">
                  {formatTokenAmount(rec.totalStroops)} {tokenSymbol}{" "}
                  <span className="text-[11px] text-zinc-500">{rec.sharePct.toFixed(0)}%</span>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/30">
                <div
                  style={{ width: `${Math.max(4, rec.sharePct)}%`, backgroundColor: color }}
                  className="h-full rounded-full"
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
