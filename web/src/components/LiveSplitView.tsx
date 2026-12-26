import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Broadcast,
  CaretDown,
  Check,
  CheckCircle,
  Clock,
  Code,
  CopySimple,
  Eye,
  Lightning,
  PaperPlaneTilt,
  Receipt,
  ShareNetwork,
  Wallet,
} from "@phosphor-icons/react";
import {
  EXPLORER_CONTRACT_URL,
  EXPLORER_TX_URL,
  formatExpiry,
  formatTokenAmount,
  getTokenInfo,
  parseTokenAmount,
  shortAddr,
  splitShareStroops,
} from "../lib/config";
import {
  type InvoiceRecord,
  type MuxedDepositEvent,
  type PaymentResult,
  type WalletSigner,
  fetchRecipientBalances,
  payInvoiceFlowA,
  sendDirectDepositFlowB,
  settleDepositFlowB,
} from "../lib/stellar";
import { AddressChip, Button, StatusDot, Tooltip } from "./ui/Primitives";
import { ReceiptModal } from "./ReceiptModal";
import { WeirDiagram } from "./WeirDiagram";

interface LiveSplitViewProps {
  splitterId: string;
  invoices: InvoiceRecord[];
  activeInvoice: InvoiceRecord | null;
  payerSigner: WalletSigner;
  signerMode: "freighter" | "demo";
  isWrongNetwork: boolean;
  deposits: MuxedDepositEvent[];
  isClientMode: boolean;
  loadingState: boolean;
  onSelectInvoice: (id: bigint) => void;
  onGoToInvoices: () => void;
  onToggleClientMode?: () => void;
  onConnectFreighter: () => Promise<void>;
  onPaymentComplete: () => Promise<void>;
  onEnsurePayerFunded: () => Promise<void>;
}

interface ReceiptModalData {
  invoice: InvoiceRecord;
  txHash: string;
  ledger?: number;
  amountStroops: bigint;
  flow?: "A" | "B";
  payer?: string;
}

interface ReceiptState extends PaymentResult {
  flow: "A" | "B";
  amountStroops: bigint;
  invoiceId: bigint;
  tokenSymbol: string;
}

export function LiveSplitView({
  splitterId,
  invoices,
  activeInvoice,
  payerSigner,
  signerMode,
  isWrongNetwork,
  deposits,
  isClientMode,
  loadingState,
  onSelectInvoice,
  onGoToInvoices,
  onToggleClientMode,
  onConnectFreighter,
  onPaymentComplete,
  onEnsurePayerFunded,
}: LiveSplitViewProps) {
  const [openAmountInput, setOpenAmountInput] = useState("10");
  const [busyFlow, setBusyFlow] = useState<"A" | "B" | "SETTLE" | null>(null);
  const [busyStep, setBusyStep] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [receiptModalData, setReceiptModalData] = useState<ReceiptModalData | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [recipientBalances, setRecipientBalances] = useState<Record<string, bigint | null>>({});
  const [deltaStroops, setDeltaStroops] = useState<bigint[] | null>(null);
  const switcherRef = useRef<HTMLDivElement>(null);
  const deltaTimerRef = useRef<number | null>(null);

  const tokenInfo = activeInvoice ? getTokenInfo(activeInvoice.token) : getTokenInfo("");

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

  const loadRecipientBalances = useCallback(async () => {
    if (!activeInvoice) {
      setRecipientBalances({});
      return;
    }
    const bals = await fetchRecipientBalances(
      activeInvoice.token,
      activeInvoice.splits.map((s) => s.recipient)
    );
    setRecipientBalances(bals);
  }, [activeInvoice]);

  useEffect(() => {
    void loadRecipientBalances();
  }, [loadRecipientBalances]);

  useEffect(() => {
    return () => {
      if (deltaTimerRef.current !== null) window.clearTimeout(deltaTimerRef.current);
    };
  }, []);

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
  };

  let activeAmountStroops = activeInvoice?.amount ?? 0n;
  if (activeInvoice && activeInvoice.amount === 0n) {
    try {
      activeAmountStroops = parseTokenAmount(openAmountInput);
    } catch {
      activeAmountStroops = 0n;
    }
  }

  const runFlow = async (flow: "A" | "B") => {
    if (!activeInvoice) return;
    setErrorMsg(null);
    setReceipt(null);
    if (signerMode === "freighter" && isWrongNetwork) {
      setErrorMsg("Switch Freighter to Stellar Testnet before signing.");
      return;
    }
    if (activeAmountStroops <= 0n) {
      setErrorMsg(`Enter an amount greater than 0 ${tokenInfo.symbol}.`);
      return;
    }
    setBusyFlow(flow);
    try {
      if (signerMode === "demo") {
        setBusyStep("Funding demo payer…");
        await onEnsurePayerFunded();
      } else {
        setBusyStep("Confirm in Freighter…");
      }
      const result =
        flow === "A"
          ? await payInvoiceFlowA(
              payerSigner,
              splitterId,
              activeInvoice.id,
              activeInvoice.token,
              activeAmountStroops
            )
          : await sendDirectDepositFlowB(
              payerSigner,
              splitterId,
              activeInvoice.id,
              activeInvoice.token,
              activeAmountStroops
            );

      setReceipt({
        ...result,
        flow,
        amountStroops: activeAmountStroops,
        invoiceId: activeInvoice.id,
        tokenSymbol: tokenInfo.symbol,
      });

      if (flow === "A") {
        const shares = splitShareStroops(activeAmountStroops, activeInvoice.splits);
        setDeltaStroops(shares);
        if (deltaTimerRef.current !== null) window.clearTimeout(deltaTimerRef.current);
        deltaTimerRef.current = window.setTimeout(() => setDeltaStroops(null), 8_000);
      }

      await Promise.all([onPaymentComplete(), loadRecipientBalances()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFlow(null);
      setBusyStep("");
    }
  };

  const expiryInfo = activeInvoice ? formatExpiry(activeInvoice.expiresAt) : null;
  const isExpired = expiryInfo?.expired ?? false;

  const handleSettleNow = async () => {
    if (!activeInvoice || !receipt) return;
    setErrorMsg(null);
    if (signerMode === "freighter" && isWrongNetwork) {
      setErrorMsg("Switch Freighter to Stellar Testnet before signing.");
      return;
    }
    setBusyFlow("SETTLE");
    setBusyStep(signerMode === "demo" ? "Settling permissionlessly…" : "Confirm settle in Freighter…");
    try {
      if (signerMode === "demo") await onEnsurePayerFunded();
      const { txHash } = await settleDepositFlowB(
        payerSigner,
        splitterId,
        receipt.invoiceId,
        receipt.amountStroops
      );
      setReceipt({
        ...receipt,
        txHash,
        flow: "A",
      });
      const shares = splitShareStroops(receipt.amountStroops, activeInvoice.splits);
      setDeltaStroops(shares);
      if (deltaTimerRef.current !== null) window.clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = window.setTimeout(() => setDeltaStroops(null), 8_000);
      await Promise.all([onPaymentComplete(), loadRecipientBalances()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFlow(null);
      setBusyStep("");
    }
  };

  const shareUrl = (() => {
    if (!activeInvoice) return window.location.origin;
    const url = new URL(window.location.origin);
    url.searchParams.set("splitter", splitterId);
    url.searchParams.set("invoice", String(activeInvoice.id));
    url.searchParams.set("mode", "pay");
    return url.toString();
  })();

  const embedSnippet = activeInvoice
    ? `<a href="${shareUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#14b8a6;color:#042f2e;font:600 14px system-ui,sans-serif;text-decoration:none;">Pay ${activeInvoice.amount > 0n ? `${formatTokenAmount(activeInvoice.amount)} ${tokenInfo.symbol}` : tokenInfo.symbol} with Splitweir</a>`
    : "";

  const cliCommand = activeInvoice
    ? `stellar contract invoke --id ${activeInvoice.token} --source-account <KEY> --network testnet -- transfer --from <G_ADDR> --to ${activeInvoice.muxedAddress} --amount ${activeAmountStroops > 0n ? String(activeAmountStroops) : "50000000"}`
    : "";

  const recentEvents = (() => {
    if (!activeInvoice) return deposits.slice(0, 5);
    const matching = deposits.filter((ev) => ev.muxedId === String(activeInvoice.id));
    const others = deposits.filter((ev) => ev.muxedId !== String(activeInvoice.id));
    return [...matching, ...others].slice(0, 5);
  })();

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      {isClientMode ? (
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs text-zinc-400">
                Invoice {activeInvoice ? `#${String(activeInvoice.id)}` : ""}
              </span>
              {activeInvoice && <StatusDot status={activeInvoice.status} />}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white">
              {activeInvoice?.memoLabel || "Hosted Invoice"}
            </h1>
            <p className="text-sm text-zinc-400">
              Non-custodial payment link. Funds route directly to recipients on settlement.
            </p>
          </div>
          <Tooltip
            align="right"
            content="Verify this MerchantSplitter contract on Stellar Expert."
          >
            <AddressChip
              value={splitterId}
              href={EXPLORER_CONTRACT_URL(splitterId)}
              head={6}
              tail={5}
            />
          </Tooltip>
        </section>
      ) : (
        <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              One link. Instant splits.
            </h1>
            <p className="text-sm text-zinc-400">
              Send clients one memo-free <span className="font-mono text-teal-300">W…</span> link. Payments split straight to every wallet.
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
            {activeInvoice && onToggleClientMode && (
              <Tooltip
                align="right"
                content="Preview the clean payment page your client sees."
              >
                <Button size="sm" variant="ghost" onClick={onToggleClientMode}>
                  <Eye className="h-3.5 w-3.5" weight="duotone" />
                  Client view
                </Button>
              </Tooltip>
            )}
            {activeInvoice && (
              <Tooltip align="right" content="Copy an HTML pay button snippet for your site or README.">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => copy("embed", embedSnippet)}
                >
                  {copiedKey === "embed" ? (
                    <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />
                  ) : (
                    <Code className="h-3.5 w-3.5" weight="bold" />
                  )}
                  {copiedKey === "embed" ? "Copied" : "Embed"}
                </Button>
              </Tooltip>
            )}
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
                {copiedKey === "share" ? "Copied link" : "Share link"}
              </Button>
            )}
          </div>
        </section>
      )}

      {!activeInvoice ? (
        <div className="rounded-2xl bg-surface p-10 text-center text-sm text-zinc-400 ring-1 ring-white/[0.06]">
          {loadingState ? "Loading live Stellar Testnet invoices…" : "No invoice selected."}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            {!isClientMode && invoices.length > 1 ? (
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
                      className="absolute left-0 top-full z-40 mt-2 max-h-64 w-80 overflow-y-auto rounded-2xl bg-raised p-1.5 shadow-2xl shadow-black/70 ring-1 ring-white/[0.09]"
                    >
                      {invoices.map((inv) => {
                        const active = activeInvoice.id === inv.id;
                        const invToken = getTokenInfo(inv.token).symbol;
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
                              setDeltaStroops(null);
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
                                {inv.amount > 0n
                                  ? `${formatTokenAmount(inv.amount)} ${invToken}`
                                  : `Open · ${invToken}`}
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
                  {isClientMode ? "Live payment split" : activeInvoice.memoLabel}
                </span>
                {!isClientMode && <StatusDot status={activeInvoice.status} />}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
              {expiryInfo && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    expiryInfo.expired
                      ? "bg-rose-500/15 text-rose-300"
                      : "bg-white/[0.04] text-zinc-300"
                  }`}
                >
                  <Clock className="h-3 w-3" weight="duotone" />
                  {expiryInfo.text}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-zinc-400">
                <Wallet className="h-3 w-3 text-teal-400" weight="duotone" />
                {signerMode === "freighter"
                  ? `Freighter ${shortAddr(payerSigner.publicKey, 4, 4)}`
                  : "Demo Payer"}
              </span>
              <span className="font-mono tabular-nums">
                {activeInvoice.paymentCount > 0
                  ? `${formatTokenAmount(activeInvoice.totalPaid)} ${tokenInfo.symbol} routed`
                  : activeInvoice.amount === 0n
                  ? "Open amount"
                  : `${formatTokenAmount(activeInvoice.amount)} ${tokenInfo.symbol} fixed`}
              </span>
            </div>
          </div>

          <WeirDiagram
            muxedAddress={activeInvoice.muxedAddress}
            invoiceId={activeInvoice.id}
            amountStroops={activeAmountStroops}
            tokenSymbol={tokenInfo.symbol}
            isOpenAmount={activeInvoice.amount === 0n && activeInvoice.status === "Open"}
            amountInput={openAmountInput}
            onAmountChange={setOpenAmountInput}
            splits={activeInvoice.splits}
            recipientBalances={recipientBalances}
            deltaStroops={deltaStroops}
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

          {activeInvoice.status === "Open" && !isExpired ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Tooltip
                align="left"
                content="Flow A (1 tx): pays W… and splits straight to all recipients. Contract holds 0."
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
                    : `Pay & Split ${activeAmountStroops > 0n ? formatTokenAmount(activeAmountStroops) : "0"} ${tokenInfo.symbol}`}
                </Button>
              </Tooltip>
              <Tooltip
                align="center"
                content="Flow B: sends directly to the W… address without a memo. Merchant settles in Dashboard."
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
              {!isClientMode && (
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
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-xs text-zinc-400 ring-1 ring-white/[0.06]">
              <span>
                {isExpired
                  ? "This invoice has expired and no longer accepts payments."
                  : `Fixed invoice already ${activeInvoice.status.toLowerCase()}.`}
              </span>
              {!isClientMode && invoices.some((i) => i.status === "Open") && (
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

          {isClientMode && signerMode === "demo" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-4 py-2.5 text-xs text-zinc-400 ring-1 ring-white/[0.06]">
              <span>Using auto-funded Testnet demo payer.</span>
              <button
                type="button"
                onClick={() => void onConnectFreighter()}
                className="cursor-pointer font-medium text-teal-300 transition-colors hover:text-teal-200"
              >
                Pay with Freighter instead
              </button>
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
                        ? `${formatTokenAmount(receipt.amountStroops)} ${receipt.tokenSymbol} split live on Testnet`
                        : `${formatTokenAmount(receipt.amountStroops)} ${receipt.tokenSymbol} deposited to W…`}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-teal-300/80 tabular-nums">
                      Ledger {receipt.ledger} · to_muxed_id {String(receipt.invoiceId)}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setReceiptModalData({
                        invoice: activeInvoice,
                        txHash: receipt.txHash,
                        ledger: receipt.ledger,
                        amountStroops: receipt.amountStroops,
                        flow: receipt.flow,
                        payer: payerSigner.publicKey,
                      })
                    }
                  >
                    <Receipt className="h-3.5 w-3.5" weight="duotone" />
                    Receipt
                  </Button>
                  <AddressChip
                    value={receipt.txHash}
                    href={EXPLORER_TX_URL(receipt.txHash)}
                    head={6}
                    tail={5}
                  />
                  {receipt.flow === "B" && (
                    <Tooltip
                      align="right"
                      content="Permissionless: any wallet can settle this locked Flow B deposit now."
                    >
                      <Button
                        size="sm"
                        variant="primary"
                        loading={busyFlow === "SETTLE"}
                        disabled={busyFlow !== null}
                        onClick={() => void handleSettleNow()}
                      >
                        {busyFlow === "SETTLE" ? busyStep : "Settle now"}
                      </Button>
                    </Tooltip>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <section className="rounded-2xl bg-surface p-4 ring-1 ring-white/[0.06] sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <Broadcast className="h-4 w-4 text-teal-400" weight="duotone" />
                <span>Recent on-chain activity</span>
              </div>
              {!isClientMode && (
                <button
                  type="button"
                  onClick={onGoToInvoices}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-zinc-400 transition-colors hover:text-teal-300"
                >
                  Full ledger
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>

            {recentEvents.length === 0 ? (
              <p className="py-2 text-xs text-zinc-500">
                No on-chain transfers in the last 9,500 ledgers — trigger one above to watch it land live.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {recentEvents.map((ev) => {
                  const evSymbol = getTokenInfo(ev.tokenId).symbol;
                  const matchingInv = invoices.find((i) => String(i.id) === ev.muxedId);
                  return (
                    <li
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-medium text-teal-300 tabular-nums">
                          #{ev.muxedId}
                        </span>
                        <span className="truncate font-mono text-zinc-400">
                          {shortAddr(ev.from, 5, 4)}
                        </span>
                        <span className="hidden font-mono text-[11px] text-zinc-600 tabular-nums sm:inline">
                          Ledger {ev.ledger}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono font-medium text-emerald-300 tabular-nums">
                          +{formatTokenAmount(ev.amountStroops)} {evSymbol}
                        </span>
                        {matchingInv && (
                          <button
                            type="button"
                            aria-label={`View receipt for invoice ${ev.muxedId}`}
                            onClick={() =>
                              setReceiptModalData({
                                invoice: matchingInv,
                                txHash: ev.txHash,
                                ledger: ev.ledger,
                                amountStroops: ev.amountStroops,
                                payer: ev.from,
                              })
                            }
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-white/[0.045] text-zinc-400 transition-colors hover:bg-white/[0.1] hover:text-teal-300"
                          >
                            <Receipt className="h-3.5 w-3.5" weight="duotone" />
                          </button>
                        )}
                        <AddressChip
                          value={ev.txHash}
                          href={EXPLORER_TX_URL(ev.txHash)}
                          head={5}
                          tail={4}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {receiptModalData && (
            <ReceiptModal
              open={true}
              onClose={() => setReceiptModalData(null)}
              splitterId={splitterId}
              invoice={receiptModalData.invoice}
              txHash={receiptModalData.txHash}
              ledger={receiptModalData.ledger}
              amountStroops={receiptModalData.amountStroops}
              flow={receiptModalData.flow}
              payer={receiptModalData.payer}
            />
          )}
        </div>
      )}
    </div>
  );
}
