import { useEffect, useRef, useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  CaretDown,
  Check,
  CheckCircle,
  CopySimple,
  Lightning,
  PaperPlaneTilt,
  ShareNetwork,
} from "@phosphor-icons/react";
import {
  CONFIG,
  EXPLORER_CONTRACT_URL,
  EXPLORER_TX_URL,
  stroopsToXlm,
  xlmToStroops,
} from "../lib/config";
import {
  type InvoiceRecord,
  type PaymentResult,
  payInvoiceFlowA,
  sendDirectDepositFlowB,
} from "../lib/stellar";
import { AddressChip, Button, StatusDot, Tooltip } from "./ui/Primitives";
import { WeirDiagram } from "./WeirDiagram";

interface LiveSplitViewProps {
  splitterId: string;
  invoices: InvoiceRecord[];
  activeInvoice: InvoiceRecord | null;
  payerKeypair: Keypair;
  loadingState: boolean;
  onSelectInvoice: (id: bigint) => void;
  onGoToInvoices: () => void;
  onPaymentComplete: () => Promise<void>;
  onEnsurePayerFunded: () => Promise<void>;
}

interface ReceiptState extends PaymentResult {
  flow: "A" | "B";
  amountStroops: bigint;
  invoiceId: bigint;
}

export function LiveSplitView({
  splitterId,
  invoices,
  activeInvoice,
  payerKeypair,
  loadingState,
  onSelectInvoice,
  onGoToInvoices,
  onPaymentComplete,
  onEnsurePayerFunded,
}: LiveSplitViewProps) {
  const [openAmountInput, setOpenAmountInput] = useState("10");
  const [busyFlow, setBusyFlow] = useState<"A" | "B" | null>(null);
  const [busyStep, setBusyStep] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSwitcherOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [switcherOpen]);

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
  };

  let activeAmountStroops = activeInvoice?.amount ?? 0n;
  if (activeInvoice && activeInvoice.amount === 0n) {
    try {
      activeAmountStroops = xlmToStroops(openAmountInput);
    } catch {
      activeAmountStroops = 0n;
    }
  }

  const runFlow = async (flow: "A" | "B") => {
    if (!activeInvoice) return;
    setErrorMsg(null);
    setReceipt(null);
    if (activeAmountStroops <= 0n) {
      setErrorMsg("Enter an amount greater than 0 XLM.");
      return;
    }
    setBusyFlow(flow);
    try {
      setBusyStep("Funding testnet payer…");
      await onEnsurePayerFunded();
      setBusyStep(flow === "A" ? "Splitting on Stellar…" : "Sending to W……");
      const result =
        flow === "A"
          ? await payInvoiceFlowA(
              payerKeypair,
              splitterId,
              activeInvoice.id,
              activeInvoice.token,
              activeAmountStroops
            )
          : await sendDirectDepositFlowB(
              payerKeypair,
              splitterId,
              activeInvoice.id,
              activeAmountStroops
            );
      setReceipt({
        ...result,
        flow,
        amountStroops: activeAmountStroops,
        invoiceId: activeInvoice.id,
      });
      await onPaymentComplete();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFlow(null);
      setBusyStep("");
    }
  };

  const shareUrl = activeInvoice
    ? `${window.location.origin}/?splitter=${encodeURIComponent(splitterId)}&invoice=${encodeURIComponent(String(activeInvoice.id))}`
    : window.location.origin;

  const cliCommand = activeInvoice
    ? `stellar contract invoke --id ${CONFIG.nativeXlmSacId} --source-account <KEY> --network testnet -- transfer --from <G_ADDR> --to ${activeInvoice.muxedAddress} --amount ${activeAmountStroops > 0n ? String(activeAmountStroops) : "50000000"}`
    : "";

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            One link. Instant splits.
          </h1>
          <p className="text-sm text-zinc-400">
            Memo-free <span className="font-mono text-teal-300">W…</span> addresses on Stellar Protocol 30.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tooltip
            align="right"
            content="View this MerchantSplitter contract on Stellar Expert."
          >
            <AddressChip
              value={splitterId}
              href={EXPLORER_CONTRACT_URL(splitterId)}
              head={6}
              tail={5}
            />
          </Tooltip>
          {activeInvoice && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => copy("share", shareUrl)}
            >
              {copiedKey === "share" ? (
                <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />
              ) : (
                <ShareNetwork className="h-3.5 w-3.5" weight="duotone" />
              )}
              {copiedKey === "share" ? "Copied" : "Share link"}
            </Button>
          )}
        </div>
      </section>

      {!activeInvoice ? (
        <div className="rounded-2xl bg-surface p-10 text-center text-sm text-zinc-400 ring-1 ring-white/[0.06]">
          {loadingState ? "Loading live Stellar Testnet invoices…" : "No invoice selected."}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            {invoices.length > 1 ? (
              <div ref={switcherRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={switcherOpen}
                  onClick={() => setSwitcherOpen((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.07] transition-colors hover:bg-white/[0.08]"
                >
                  <span className="font-mono text-xs text-zinc-400 tabular-nums">
                    #{String(activeInvoice.id)}
                  </span>
                  <span className="text-sm font-medium text-zinc-100">
                    {activeInvoice.memoLabel}
                  </span>
                  <StatusDot status={activeInvoice.status} />
                  <CaretDown
                    className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-150 ${
                      switcherOpen ? "rotate-180" : ""
                    }`}
                    weight="bold"
                  />
                </button>

                <AnimatePresence>
                  {switcherOpen && (
                    <motion.div
                      role="listbox"
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      className="absolute left-0 top-full z-40 mt-2 max-h-64 w-72 overflow-y-auto rounded-2xl bg-raised p-1.5 shadow-2xl shadow-black/70 ring-1 ring-white/[0.09]"
                    >
                      {invoices.map((inv) => {
                        const active = activeInvoice.id === inv.id;
                        const dotClass =
                          inv.status === "Paid"
                            ? "bg-teal-400"
                            : inv.status === "Cancelled"
                            ? "bg-zinc-500"
                            : "bg-amber-400";
                        return (
                          <button
                            key={String(inv.id)}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              setReceipt(null);
                              setErrorMsg(null);
                              onSelectInvoice(inv.id);
                              setSwitcherOpen(false);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                              active
                                ? "bg-white/[0.09] text-white"
                                : "text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                              <span className="shrink-0 font-mono text-zinc-400 tabular-nums">
                                #{String(inv.id)}
                              </span>
                              <span className="truncate font-medium">{inv.memoLabel}</span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                                {inv.amount > 0n ? `${stroopsToXlm(inv.amount)} XLM` : "Open"}
                              </span>
                              {active && (
                                <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-zinc-200">
                  {activeInvoice.memoLabel}
                </span>
                <StatusDot status={activeInvoice.status} />
              </div>
            )}
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              {activeInvoice.paymentCount > 0
                ? `${stroopsToXlm(activeInvoice.totalPaid)} XLM routed`
                : activeInvoice.amount === 0n
                ? "Open amount"
                : `${stroopsToXlm(activeInvoice.amount)} XLM fixed`}
            </span>
          </div>

          <WeirDiagram
            muxedAddress={activeInvoice.muxedAddress}
            invoiceId={activeInvoice.id}
            amountStroops={activeAmountStroops}
            isOpenAmount={activeInvoice.amount === 0n && activeInvoice.status === "Open"}
            amountInput={openAmountInput}
            onAmountChange={setOpenAmountInput}
            splits={activeInvoice.splits}
            pulsing={busyFlow !== null}
            settled={activeInvoice.status === "Paid" || receipt !== null}
          />

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 px-4 py-3 text-xs text-rose-200 ring-1 ring-rose-500/20"
            >
              {errorMsg}
            </div>
          )}

          {activeInvoice.status === "Open" ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Tooltip
                align="left"
                content="Flow A (1 tx): pays W… and splits XLM straight to all recipients. 0 held."
                className="flex-1"
              >
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  loading={busyFlow === "A"}
                  disabled={busyFlow !== null}
                  onClick={() => runFlow("A")}
                >
                  <Lightning className="h-4 w-4" weight="duotone" />
                  {busyFlow === "A"
                    ? busyStep
                    : `Split ${activeAmountStroops > 0n ? stroopsToXlm(activeAmountStroops) : "0"} XLM Live`}
                </Button>
              </Tooltip>
              <Tooltip
                align="center"
                content="Flow B: simulates a memo-free wallet transfer to W…. Owner settles in Invoices."
                className="sm:w-52"
              >
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  loading={busyFlow === "B"}
                  disabled={busyFlow !== null}
                  onClick={() => runFlow("B")}
                >
                  <PaperPlaneTilt className="h-4 w-4" weight="duotone" />
                  {busyFlow === "B" ? busyStep : "Send Raw W…"}
                </Button>
              </Tooltip>
              <Tooltip
                align="right"
                content="Copy a stellar-cli command to send this raw W… transfer from your terminal."
              >
                <Button
                  variant="ghost"
                  size="lg"
                  onClick={() => copy("cli", cliCommand)}
                >
                  {copiedKey === "cli" ? (
                    <Check className="h-4 w-4 text-teal-400" weight="bold" />
                  ) : (
                    <CopySimple className="h-4 w-4" />
                  )}
                  {copiedKey === "cli" ? "Copied" : "CLI"}
                </Button>
              </Tooltip>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-xs text-zinc-400 ring-1 ring-white/[0.06]">
              <span>Fixed invoice already {activeInvoice.status.toLowerCase()}.</span>
              {invoices.some((i) => i.status === "Open") && (
                <button
                  type="button"
                  onClick={() => {
                    const openInv = invoices.find((i) => i.status === "Open");
                    if (openInv) onSelectInvoice(openInv.id);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-teal-300 hover:text-teal-200"
                >
                  Open live invoice
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <AnimatePresence>
            {receipt && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
                className="flex flex-col gap-3 rounded-2xl bg-teal-500/10 p-4 ring-1 ring-teal-500/25 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  <CheckCircle className="h-5 w-5 shrink-0 text-teal-400" weight="duotone" />
                  <div className="leading-tight">
                    <div className="text-sm font-medium text-teal-100">
                      {receipt.flow === "A"
                        ? `${stroopsToXlm(receipt.amountStroops)} XLM split on Testnet`
                        : `${stroopsToXlm(receipt.amountStroops)} XLM deposited to W…`}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-teal-300/80 tabular-nums">
                      Ledger {receipt.ledger} · to_muxed_id {String(receipt.invoiceId)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <AddressChip
                    value={receipt.txHash}
                    href={EXPLORER_TX_URL(receipt.txHash)}
                    head={6}
                    tail={5}
                  />
                  {receipt.flow === "B" && (
                    <Button size="sm" variant="primary" onClick={onGoToInvoices}>
                      Reconcile
                      <ArrowRight className="h-3.5 w-3.5" weight="bold" />
                    </Button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
