import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  CaretDown,
  Check,
  CheckCircle,
  Clock,
  Code,
  Eye,
  SealCheck,
  ShareNetwork,
  Wallet,
  X,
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
import { formatError } from "../lib/errors";
import {
  type InvoiceRecord,
  type MuxedDepositEvent,
  type PaymentResult,
  type WalletSigner,
  fetchRecipientBalances,
  fundWithFriendbot,
  payInvoiceFlowA,
  sendDirectDepositFlowB,
  settleDepositFlowB,
} from "../lib/stellar";
import { LedgerStreamIcon, MuxNodeIcon, SplitFlowIcon, TerminalCodeIcon } from "./ui/Icons";
import { AddressChip, Button, StatusDot, Tooltip } from "./ui/Primitives";
import { CheckoutSkeleton } from "./ui/Skeletons";
import { type ReceiptFlow, ReceiptModal } from "./ReceiptModal";
import { WeirDiagram } from "./WeirDiagram";

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86_400)}d ago`;
}

interface LiveSplitViewProps {
  splitterId: string;
  invoices: InvoiceRecord[];
  activeInvoice: InvoiceRecord | null;
  payerSigner: WalletSigner;
  merchantSigner: WalletSigner;
  isOwner: boolean;
  signerMode: "wallet" | "demo";
  walletName: string;
  isWrongNetwork: boolean;
  isWalletUnfunded: boolean;
  deposits: MuxedDepositEvent[];
  isClientMode: boolean;
  isDemoSplitter: boolean;
  loadingState: boolean;
  onSelectInvoice: (id: bigint) => void;
  onGoToInvoices: () => void;
  onCreateOwn: () => void;
  onToggleClientMode?: () => void;
  onOpenWalletModal: () => void;
  onPaymentComplete: () => Promise<void>;
  onEnsurePayerFunded: (onFunding?: () => void) => Promise<void>;
  onEnsureMerchantFunded: () => Promise<void>;
}

interface ReceiptState extends PaymentResult {
  flow: ReceiptFlow;
  amountStroops: bigint;
  invoiceId: bigint;
  tokenSymbol: string;
}

interface ReceiptModalData {
  invoice: InvoiceRecord;
  txHash: string;
  ledger?: number;
  amountStroops: bigint;
  flow?: ReceiptFlow;
  payer?: string;
}

export function LiveSplitView({
  splitterId,
  invoices,
  activeInvoice,
  payerSigner,
  merchantSigner,
  isOwner,
  signerMode,
  walletName,
  isWrongNetwork,
  isWalletUnfunded,
  deposits,
  isClientMode,
  isDemoSplitter,
  loadingState,
  onSelectInvoice,
  onGoToInvoices,
  onCreateOwn,
  onToggleClientMode,
  onOpenWalletModal,
  onPaymentComplete,
  onEnsurePayerFunded,
  onEnsureMerchantFunded,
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
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem("splitweir_demo_banner_dismissed") === "1";
    } catch {
      return false;
    }
  });
  const switcherRef = useRef<HTMLDivElement>(null);
  const deltaTimerRef = useRef<number | null>(null);

  const dismissBanner = () => {
    setBannerDismissed(true);
    try {
      sessionStorage.setItem("splitweir_demo_banner_dismissed", "1");
    } catch {
    }
  };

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
    setReceipt(null);
    setErrorMsg(null);
    setDeltaStroops(null);
  }, [activeInvoice?.id]);

  useEffect(() => {
    return () => {
      if (deltaTimerRef.current !== null) window.clearTimeout(deltaTimerRef.current);
    };
  }, []);

  if (loadingState && !activeInvoice) {
    return <CheckoutSkeleton />;
  }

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

  const handleActivateRecipient = async (address: string) => {
    setErrorMsg(null);
    try {
      await fundWithFriendbot(address);
      await loadRecipientBalances();
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const runFlow = async (flow: "A" | "B") => {
    if (!activeInvoice) return;
    setErrorMsg(null);
    setReceipt(null);
    if (signerMode === "wallet" && isWrongNetwork) {
      setErrorMsg(`Switch ${walletName} to Stellar Testnet before signing.`);
      return;
    }
    if (signerMode === "wallet" && isWalletUnfunded) {
      setErrorMsg(`Your ${walletName} Testnet wallet is unfunded. Open it in the bottom-left dock and click Fund Testnet XLM.`);
      return;
    }
    if (activeAmountStroops <= 0n) {
      setErrorMsg(`Enter an amount greater than 0 ${tokenInfo.symbol}.`);
      return;
    }
    if (flow === "A") {
      const unfunded = activeInvoice.splits.find(
        (s) => s.recipient.startsWith("G") && recipientBalances[s.recipient] === null
      );
      if (unfunded) {
        setErrorMsg(
          `Recipient ${unfunded.role?.trim() || shortAddr(unfunded.recipient, 5, 4)} isn't funded on Testnet yet. Click Fund Testnet on its card first.`
        );
        return;
      }
    }
    setBusyFlow(flow);
    try {
      if (signerMode === "demo") {
        const paymentStep = flow === "A" ? "Splitting…" : "Depositing…";
        setBusyStep(paymentStep);
        await onEnsurePayerFunded(() => setBusyStep("Funding payer…"));
        setBusyStep(paymentStep);
      } else {
        setBusyStep(`Confirm in ${walletName}…`);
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
      setErrorMsg(formatError(err));
    } finally {
      setBusyFlow(null);
      setBusyStep("");
    }
  };

  const expiryInfo = activeInvoice ? formatExpiry(activeInvoice.expiresAt) : null;
  const isExpired = expiryInfo?.expired ?? false;

  const canSettle = isOwner && !isClientMode;

  const handleSettleNow = async () => {
    if (!activeInvoice || !receipt || !canSettle) return;
    setErrorMsg(null);
    if (signerMode === "wallet" && isWrongNetwork) {
      setErrorMsg(`Switch ${walletName} to Stellar Testnet before signing.`);
      return;
    }
    if (signerMode === "wallet" && isWalletUnfunded) {
      setErrorMsg(`Your ${walletName} Testnet wallet is unfunded. Open it in the bottom-left dock and click Fund Testnet XLM.`);
      return;
    }
    setBusyFlow("SETTLE");
    setBusyStep(signerMode === "demo" ? "Settling…" : `Confirm settle in ${walletName}…`);
    try {
      if (signerMode === "demo") await onEnsureMerchantFunded();
      const { txHash, ledger } = await settleDepositFlowB(
        merchantSigner,
        splitterId,
        receipt.invoiceId,
        receipt.amountStroops
      );
      setReceipt({
        ...receipt,
        txHash,
        ledger,
        flow: "B_SETTLED",
      });
      const shares = splitShareStroops(receipt.amountStroops, activeInvoice.splits);
      setDeltaStroops(shares);
      if (deltaTimerRef.current !== null) window.clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = window.setTimeout(() => setDeltaStroops(null), 8_000);
      await Promise.all([onPaymentComplete(), loadRecipientBalances()]);
    } catch (err) {
      setErrorMsg(formatError(err));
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

  const invoiceEvents = activeInvoice
    ? deposits.filter((ev) => ev.muxedId === String(activeInvoice.id))
    : [];
  const latestInvoiceDeposit = invoiceEvents[0] ?? null;
  const visibleEvents = invoiceEvents.slice(0, 5);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {isDemoSplitter && !isClientMode && !bannerDismissed && (
        <div className="surface-tile flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-4 py-2.5 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="shrink-0 rounded-md bg-teal-500/14 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-300">
              Testnet Sandbox
            </span>
            <span className="text-zinc-300">
              Memo-free Stellar W… links that split straight to every wallet. Click Pay &amp; Split with auto-funded XLM.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onCreateOwn}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-teal-300 transition-colors hover:text-teal-200"
            >
              Create yours
              <ArrowRight className="h-3.5 w-3.5" weight="bold" />
            </button>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Dismiss demo intro"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.08] hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" weight="bold" />
            </button>
          </div>
        </div>
      )}
      {!activeInvoice ? (
        <div className="surface-stage rounded-3xl p-10 text-center text-sm text-zinc-400">
          No invoice selected.
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {!isClientMode && invoices.length > 1 ? (
                  <div ref={switcherRef} className="relative lg:hidden">
                    <button
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={switcherOpen}
                      onClick={() => setSwitcherOpen((v) => !v)}
                      className="surface-tile inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium text-white"
                    >
                      <span className="font-mono text-xs text-zinc-400">
                        #{String(activeInvoice.id)}
                      </span>
                      <span className="truncate">{activeInvoice.memoLabel}</span>
                      <CaretDown
                        className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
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
                          className="absolute left-0 top-full z-40 mt-2 max-h-64 w-72 overflow-y-auto rounded-2xl bg-[#161b26] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.08)]"
                        >
                          {invoices.map((inv) => {
                            const active = activeInvoice.id === inv.id;
                            const invToken = getTokenInfo(inv.token).symbol;
                            const statusTone =
                              inv.status === "Paid"
                                ? "text-teal-300"
                                : inv.status === "Cancelled"
                                ? "text-zinc-500"
                                : "text-amber-300";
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
                                    ? "bg-white/[0.1] text-white"
                                    : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                                }`}
                              >
                                <span className="truncate font-medium">{inv.memoLabel}</span>
                                <span className={`flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums ${active ? statusTone : "text-zinc-400"}`}>
                                  {inv.amount > 0n
                                    ? `${formatTokenAmount(inv.amount)} ${invToken}`
                                    : `#${String(inv.id)}`}
                                  {active && <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />}
                                </span>
                              </button>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                ) : null}

                <h1
                  className={`text-2xl font-semibold tracking-tight text-white sm:text-[28px] ${
                    !isClientMode && invoices.length > 1 ? "hidden lg:block" : "block"
                  }`}
                >
                  {activeInvoice.memoLabel}
                </h1>
                <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                  #{String(activeInvoice.id)}
                </span>
                <StatusDot status={activeInvoice.status} />
                {expiryInfo && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      expiryInfo.expired
                        ? "bg-rose-500/15 text-rose-300"
                        : "bg-white/[0.05] text-zinc-300"
                    }`}
                  >
                    <Clock className="h-3 w-3" weight="duotone" />
                    {expiryInfo.text}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <AddressChip
                  value={splitterId}
                  href={EXPLORER_CONTRACT_URL(splitterId)}
                  head={5}
                  tail={4}
                  className="px-2 py-0.5 text-[11px]"
                />
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 tabular-nums">
                  {activeInvoice.paymentCount > 0
                    ? `${formatTokenAmount(activeInvoice.totalPaid)} ${tokenInfo.symbol} routed`
                    : activeInvoice.amount === 0n
                    ? "Open amount"
                    : `${formatTokenAmount(activeInvoice.amount)} ${tokenInfo.symbol} fixed`}
                </span>
                <span className="hidden items-center gap-1 text-[11px] text-zinc-500 sm:inline-flex">
                  <Wallet className="h-3 w-3 text-teal-400" weight="duotone" />
                  {signerMode === "wallet" ? shortAddr(payerSigner.publicKey, 4, 4) : "Demo Payer"}
                </span>
              </div>
            </div>

            {!isClientMode && (
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {onToggleClientMode && (
                  <Tooltip align="right" content="Preview the clean payment page your client sees.">
                    <Button size="sm" variant="ghost" onClick={onToggleClientMode}>
                      <Eye className="h-3.5 w-3.5" weight="duotone" />
                      Client
                    </Button>
                  </Tooltip>
                )}
                <Tooltip align="right" content="Copy an HTML pay button snippet for your site or README.">
                  <Button size="sm" variant="ghost" onClick={() => copy("embed", embedSnippet)}>
                    {copiedKey === "embed" ? (
                      <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />
                    ) : (
                      <Code className="h-3.5 w-3.5" weight="bold" />
                    )}
                    {copiedKey === "embed" ? "Copied" : "Embed"}
                  </Button>
                </Tooltip>
                <Button size="sm" variant="secondary" onClick={() => copy("share", shareUrl)}>
                  {copiedKey === "share" ? (
                    <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />
                  ) : (
                    <ShareNetwork className="h-3.5 w-3.5" weight="duotone" />
                  )}
                  {copiedKey === "share" ? "Copied" : "Share"}
                </Button>
              </div>
            )}
          </section>

          <div className="space-y-4">
            <section className="surface-stage rounded-3xl p-5 sm:p-6 space-y-5">
            <WeirDiagram
              embedded
              muxedAddress={activeInvoice.muxedAddress}
              invoiceId={activeInvoice.id}
              amountStroops={activeAmountStroops}
              tokenSymbol={tokenInfo.symbol}
              isOpenAmount={activeInvoice.amount === 0n && activeInvoice.status === "Open"}
              amountInput={openAmountInput}
              onAmountChange={setOpenAmountInput}
              splits={activeInvoice.splits}
              recipientBalances={recipientBalances}
              onActivateRecipient={handleActivateRecipient}
              deltaStroops={deltaStroops}
              pulsing={busyFlow !== null}
              settled={activeInvoice.status === "Paid" || (receipt !== null && receipt.flow !== "B")}
            />

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
              >
                {errorMsg}
              </div>
            )}

            {activeInvoice.status === "Open" && !isExpired ? (
              <div className="flex flex-col gap-2.5 rounded-2xl bg-black/20 p-2 sm:flex-row sm:items-center">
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
                    <SplitFlowIcon className="h-4 w-4" />
                    {busyFlow === "A"
                      ? busyStep
                      : `Pay & Split ${activeAmountStroops > 0n ? formatTokenAmount(activeAmountStroops) : "0"} ${tokenInfo.symbol}`}
                  </Button>
                </Tooltip>
                <Tooltip
                  align="center"
                  content="Flow B: sends directly to the W… address without a memo. The splitter owner then settles it."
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
                    <MuxNodeIcon className="h-4 w-4 text-teal-300" />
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
                        <TerminalCodeIcon className="h-4 w-4" />
                      )}
                      {copiedKey === "cli" ? "Copied" : "CLI"}
                    </Button>
                  </Tooltip>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/20 px-4 py-3 text-xs text-zinc-400">
                <span>
                  {isExpired
                    ? "This invoice has expired and no longer accepts payments."
                    : activeInvoice.status === "Paid"
                    ? `Paid in full · ${formatTokenAmount(activeInvoice.totalPaid)} ${tokenInfo.symbol} split to ${activeInvoice.splits.length} recipients.`
                    : `Invoice ${activeInvoice.status.toLowerCase()}.`}
                </span>
                {activeInvoice.status === "Paid" && latestInvoiceDeposit && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setReceiptModalData({
                        invoice: activeInvoice,
                        txHash: latestInvoiceDeposit.txHash,
                        ledger: latestInvoiceDeposit.ledger,
                        amountStroops: latestInvoiceDeposit.amountStroops,
                        payer: latestInvoiceDeposit.from,
                      })
                    }
                  >
                    <SealCheck className="h-3.5 w-3.5 text-teal-300" weight="duotone" />
                    View receipt
                  </Button>
                )}
              </div>
            )}
          </section>

          {isClientMode && signerMode === "demo" && (
            <div className="surface-tile flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs text-zinc-400">
              <span>Using auto-funded Testnet demo payer.</span>
              <button
                type="button"
                onClick={onOpenWalletModal}
                className="cursor-pointer font-medium text-teal-300 transition-colors hover:text-teal-200"
              >
                Pay with wallet instead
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
                className="flex flex-col gap-3 rounded-2xl bg-gradient-to-r from-teal-500/18 via-teal-500/10 to-sky-500/10 p-4 shadow-[inset_0_1px_0_rgba(94,234,212,0.22),0_16px_40px_-14px_rgba(20,184,166,0.3)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  <CheckCircle className="h-5 w-5 shrink-0 text-teal-300" weight="duotone" />
                  <div className="leading-tight">
                    <div className="text-sm font-medium text-teal-50">
                      {receipt.flow === "B"
                        ? `${formatTokenAmount(receipt.amountStroops)} ${receipt.tokenSymbol} deposited to W…`
                        : `${formatTokenAmount(receipt.amountStroops)} ${receipt.tokenSymbol} split live on Testnet`}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-teal-200/80 tabular-nums">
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
                    <SealCheck className="h-3.5 w-3.5 text-teal-300" weight="duotone" />
                    Receipt
                  </Button>
                  <AddressChip
                    value={receipt.txHash}
                    href={EXPLORER_TX_URL(receipt.txHash)}
                    head={6}
                    tail={5}
                    className="h-8 px-3"
                  />
                  {receipt.flow === "B" && canSettle && (
                    <Tooltip
                      align="right"
                      content="You own this splitter: split this deposit to its recipients now."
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
                {receipt.flow === "B" && !canSettle && (
                  <p className="w-full text-xs text-teal-100/80">
                    {isClientMode ? (
                      "Deposit received. The merchant settles it to all recipients."
                    ) : (
                      <>
                        Owner-only reconciliation — deploy your own splitter in{" "}
                        <button
                          type="button"
                          onClick={onCreateOwn}
                          className="cursor-pointer font-medium text-teal-200 underline underline-offset-2 transition-colors hover:text-white"
                        >
                          Create Split
                        </button>{" "}
                        to test live Flow B settlement.
                      </>
                    )}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <section className="surface-stage rounded-2xl p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <LedgerStreamIcon className="h-4 w-4 text-teal-400" />
                <span>Settlements for #{String(activeInvoice.id)}</span>
              </div>
              {!isClientMode && (
                <button
                  type="button"
                  onClick={onGoToInvoices}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/[0.045] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.09] hover:text-teal-300"
                >
                  Full ledger
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>

            {visibleEvents.length === 0 ? (
              <p className="rounded-xl bg-black/20 px-4 py-3 text-xs text-zinc-500">
                No on-chain transfers for #{String(activeInvoice.id)} yet — trigger one above to watch it land live.
              </p>
            ) : (
              <div className="space-y-2">
                {visibleEvents.map((ev) => {
                  const evSymbol = getTokenInfo(ev.tokenId).symbol;
                  const matchingInv = invoices.find((i) => String(i.id) === ev.muxedId);
                  const relTime = formatRelativeTime(ev.createdAt);
                  return (
                    <div
                      key={ev.id}
                      className="surface-tile flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs transition-colors hover:bg-elevated"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="rounded-md bg-teal-500/12 px-1.5 py-0.5 font-mono text-[11px] font-medium text-teal-300 tabular-nums">
                          #{ev.muxedId}
                        </span>
                        <span className="truncate font-mono text-zinc-300">
                          {shortAddr(ev.from, 5, 4)}
                        </span>
                        <span className="hidden font-mono text-[11px] text-zinc-500 tabular-nums sm:inline">
                          L{ev.ledger}
                        </span>
                        {relTime && (
                          <span className="hidden text-[11px] text-zinc-500 md:inline">
                            {relTime}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300 tabular-nums">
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
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/[0.06] text-zinc-300 transition-colors hover:bg-white/[0.12] hover:text-teal-300"
                          >
                            <SealCheck className="h-3.5 w-3.5" weight="duotone" />
                          </button>
                        )}
                        <AddressChip
                          value={ev.txHash}
                          href={EXPLORER_TX_URL(ev.txHash)}
                          head={5}
                          tail={4}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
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
        </>
      )}
    </div>
  );
}
