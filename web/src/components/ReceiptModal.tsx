import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, CopySimple, Printer, X } from "@phosphor-icons/react";
import { QRCodeSVG } from "qrcode.react";
import {
  EXPLORER_ACCOUNT_URL,
  EXPLORER_CONTRACT_URL,
  EXPLORER_TX_URL,
  bpsToPercent,
  formatTokenAmount,
  getTokenInfo,
  shortAddr,
  splitShareStroops,
} from "../lib/config";
import type { InvoiceRecord } from "../lib/stellar";
import { Button, StatusDot } from "./ui/Primitives";

export interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  splitterId: string;
  invoice: InvoiceRecord;
  txHash: string;
  ledger?: number;
  amountStroops: bigint;
  flow?: "A" | "B";
  payer?: string;
  recipientRoles?: string[];
}

export function ReceiptModal({
  open,
  onClose,
  splitterId,
  invoice,
  txHash,
  ledger,
  amountStroops,
  flow,
  payer,
  recipientRoles,
}: ReceiptModalProps) {
  const [copiedTx, setCopiedTx] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const tokenSymbol = getTokenInfo(invoice.token).symbol;
  const effectiveAmount =
    amountStroops > 0n
      ? amountStroops
      : invoice.amount > 0n
      ? invoice.amount
      : invoice.totalPaid;
  const shares = splitShareStroops(effectiveAmount, invoice.splits);
  const txUrl = EXPLORER_TX_URL(txHash);

  const handleCopyTx = async () => {
    await navigator.clipboard.writeText(txHash);
    setCopiedTx(true);
    setTimeout(() => setCopiedTx(false), 1400);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="receipt-printable max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-raised p-6 text-zinc-100 shadow-2xl shadow-black/80 ring-1 ring-white/10"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <svg viewBox="0 0 32 32" className="h-5 w-5 shrink-0" aria-hidden="true">
                    <rect width="32" height="32" rx="8" fill="#171a21" />
                    <path
                      d="M7 16h6c3 0 4-6 8-6h4M13 16c3 0 4 6 8 6h4"
                      stroke="#14b8a6"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <circle cx="7" cy="16" r="2.1" fill="#14b8a6" />
                    <circle cx="25" cy="10" r="1.9" fill="#5eead4" />
                    <circle cx="25" cy="22" r="1.9" fill="#2dd4bf" />
                  </svg>
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Verifiable Payment Receipt
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <h2 className="text-lg font-semibold text-white">
                    #{String(invoice.id)} · {invoice.memoLabel}
                  </h2>
                  <StatusDot status={invoice.status} />
                </div>
              </div>
              <button
                type="button"
                aria-label="Close receipt"
                onClick={onClose}
                className="print:hidden inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" weight="bold" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Amount
                </div>
                <div className="mt-0.5 font-mono text-base font-semibold text-white tabular-nums">
                  {formatTokenAmount(effectiveAmount)} {tokenSymbol}
                </div>
              </div>
              {ledger !== undefined && (
                <div>
                  <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Ledger
                  </div>
                  <div className="mt-0.5 font-mono text-sm text-zinc-200 tabular-nums">
                    {ledger}
                  </div>
                </div>
              )}
              {flow && (
                <div>
                  <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Settlement
                  </div>
                  <div className="mt-0.5 text-sm text-zinc-200">
                    {flow === "A" ? "Atomic 1-tx split" : "Direct CAP-84 deposit"}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 space-y-2 rounded-xl bg-black/25 p-3.5 text-[11px] ring-1 ring-white/[0.05]">
              {payer && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-zinc-500">Payer</span>
                  <a
                    href={EXPLORER_ACCOUNT_URL(payer)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-zinc-300 hover:text-teal-300"
                  >
                    {shortAddr(payer, 8, 6)}
                  </a>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500">Splitter Contract</span>
                <a
                  href={EXPLORER_CONTRACT_URL(splitterId)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-zinc-300 hover:text-teal-300"
                >
                  {shortAddr(splitterId, 8, 6)}
                </a>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 text-zinc-500">Deposit (W…)</span>
                <span className="break-all text-right font-mono text-teal-300">
                  {shortAddr(invoice.muxedAddress, 10, 8)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500">Transaction</span>
                <a
                  href={txUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-teal-300 hover:text-teal-200"
                >
                  {shortAddr(txHash, 8, 6)}
                  <ArrowUpRight className="h-3 w-3" weight="bold" />
                </a>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Split distribution
              </div>
              <div className="overflow-x-auto rounded-xl ring-1 ring-white/[0.06]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-zinc-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Recipient</th>
                      <th className="px-3 py-2 text-right font-medium">Share</th>
                      <th className="px-3 py-2 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {invoice.splits.map((s, idx) => {
                      const role = s.role?.trim() || recipientRoles?.[idx]?.trim();
                      const isContract = s.recipient.startsWith("C");
                      const href = isContract
                        ? EXPLORER_CONTRACT_URL(s.recipient)
                        : EXPLORER_ACCOUNT_URL(s.recipient);
                      return (
                        <tr key={`${idx}-${s.recipient}`}>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {role && (
                                <span className="font-medium text-zinc-100">{role}</span>
                              )}
                              {isContract && (
                                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-sky-300">
                                  Contract
                                </span>
                              )}
                            </div>
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-[11px] text-zinc-400 hover:text-teal-300"
                            >
                              {shortAddr(s.recipient, 7, 5)}
                            </a>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-400 tabular-nums">
                            {bpsToPercent(s.bps)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-medium text-white tabular-nums">
                            {formatTokenAmount(shares[idx])} {tokenSymbol}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-5 flex flex-col items-start justify-between gap-4 border-t border-white/[0.08] pt-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-white p-1.5">
                  <QRCodeSVG value={txUrl} size={68} />
                </div>
                <div className="text-[11px] leading-snug text-zinc-400">
                  <div className="font-medium text-zinc-200">On-chain proof</div>
                  <div>Scan to verify on Stellar Expert (Testnet)</div>
                </div>
              </div>

              <div className="print:hidden flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={handleCopyTx}>
                  {copiedTx ? (
                    <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />
                  ) : (
                    <CopySimple className="h-3.5 w-3.5" />
                  )}
                  {copiedTx ? "Copied TX" : "Copy TX"}
                </Button>
                <Button size="sm" variant="primary" onClick={() => window.print()}>
                  <Printer className="h-3.5 w-3.5" weight="duotone" />
                  Print / PDF
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
