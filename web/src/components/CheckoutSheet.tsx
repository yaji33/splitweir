import { useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Send,
  Zap,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  CONFIG,
  EXPLORER_CONTRACT_URL,
  EXPLORER_TX_URL,
  shortAddr,
  stroopsToXlm,
  xlmToStroops,
} from "../lib/config";
import {
  type InvoiceRecord,
  type PaymentResult,
  payInvoiceFlowA,
  sendDirectDepositFlowB,
} from "../lib/stellar";
import { SplitBar } from "./SplitBar";

interface CheckoutSheetProps {
  splitterId: string;
  invoice: InvoiceRecord | null;
  payerKeypair: Keypair;
  onBackToStudio: () => void;
  onPaymentComplete: () => Promise<void>;
  onEnsurePayerFunded: () => Promise<void>;
}

interface ReceiptState extends PaymentResult {
  flow: "A" | "B";
  amountStroops: bigint;
}

export function CheckoutSheet({
  splitterId,
  invoice,
  payerKeypair,
  onBackToStudio,
  onPaymentComplete,
  onEnsurePayerFunded,
}: CheckoutSheetProps) {
  const [openAmountInput, setOpenAmountInput] = useState("5");
  const [busyFlow, setBusyFlow] = useState<"A" | "B" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  if (!invoice) {
    return (
      <div className="mx-auto max-w-2xl sheet p-8 text-center space-y-4">
        <p className="text-sm text-ink-muted">
          Select an invoice from Merchant Studio to preview its shareable
          memo-free checkout link.
        </p>
        <button type="button" className="btn-primary" onClick={onBackToStudio}>
          <ArrowLeft className="h-4 w-4" />
          Back to Merchant Studio
        </button>
      </div>
    );
  }

  let activeAmountStroops = invoice.amount;
  if (invoice.amount === 0n) {
    try {
      activeAmountStroops = xlmToStroops(openAmountInput);
    } catch {
      activeAmountStroops = 0n;
    }
  }

  const cliCommand = `stellar contract invoke --id ${CONFIG.nativeXlmSacId} --source-account <YOUR_KEY> --network testnet -- transfer --from <YOUR_G_ADDR> --to ${invoice.muxedAddress} --amount ${activeAmountStroops > 0n ? String(activeAmountStroops) : "50000000"}`;

  const shareUrl = `${window.location.origin}/?splitter=${encodeURIComponent(
    splitterId
  )}&invoice=${encodeURIComponent(String(invoice.id))}`;

  const runFlow = async (flow: "A" | "B") => {
    setErrorMsg(null);
    setReceipt(null);
    if (activeAmountStroops <= 0n) {
      setErrorMsg("Enter a valid XLM amount greater than 0.");
      return;
    }
    setBusyFlow(flow);
    try {
      await onEnsurePayerFunded();
      const result =
        flow === "A"
          ? await payInvoiceFlowA(
              payerKeypair,
              splitterId,
              invoice.id,
              invoice.token,
              activeAmountStroops
            )
          : await sendDirectDepositFlowB(
              payerKeypair,
              splitterId,
              invoice.id,
              activeAmountStroops
            );

      setReceipt({
        ...result,
        flow,
        amountStroops: activeAmountStroops,
      });
      await onPaymentComplete();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFlow(null);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          Merchant Studio
        </button>
        <button
          type="button"
          onClick={() => copy("share", shareUrl)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-ink underline cursor-pointer"
        >
          {copiedKey === "share" ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copiedKey === "share" ? "Link copied" : "Copy checkout link"}
        </button>
      </div>

      <article className="sheet overflow-hidden">
        <div className="border-b border-hairline p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-ink">
                  {invoice.memoLabel}
                </h1>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    invoice.status === "Paid"
                      ? "bg-emerald-tint text-emerald-ink"
                      : invoice.status === "Cancelled"
                      ? "bg-linen text-ink-muted"
                      : "bg-amber-tint text-amber-ink"
                  }`}
                >
                  {invoice.status}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                Invoice{" "}
                <span className="font-mono text-ink">#{String(invoice.id)}</span>{" "}
                · Contract{" "}
                <a
                  href={EXPLORER_CONTRACT_URL(splitterId)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-ink underline hover:text-emerald-ink"
                >
                  {shortAddr(splitterId, 6, 5)}
                </a>
              </p>
            </div>

            <div className="text-left sm:text-right">
              {invoice.amount > 0n ? (
                <p className="font-mono text-3xl font-semibold tracking-tight text-ink tabular-nums">
                  {stroopsToXlm(invoice.amount)}{" "}
                  <span className="text-base font-medium text-ink-muted">
                    XLM
                  </span>
                </p>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    className="input-field w-28 font-mono text-right tabular-nums"
                    value={openAmountInput}
                    onChange={(e) => setOpenAmountInput(e.target.value)}
                    aria-label="Open payment amount in XLM"
                  />
                  <span className="text-sm font-medium text-ink-muted">XLM</span>
                </div>
              )}
              <p className="mt-1 text-xs text-ink-subtle">
                Zero memo required · CAP-84 routed
              </p>
            </div>
          </div>
        </div>

        <div className="border-b border-hairline p-6 sm:p-8">
          <h2 className="mb-3 text-sm font-semibold text-ink">
            Where this payment goes
          </h2>
          <SplitBar splits={invoice.splits} totalStroops={activeAmountStroops} />
        </div>

        <div className="border-b border-hairline bg-parchment/60 p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="w-fit rounded-xl border border-hairline bg-sheet p-2.5">
              <QRCodeSVG value={invoice.muxedAddress} size={112} />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">
                  Direct W… Deposit Address
                </h2>
                <button
                  type="button"
                  onClick={() => copy("waddr", invoice.muxedAddress)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-ink underline cursor-pointer"
                >
                  {copiedKey === "waddr" ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === "waddr" ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="break-all rounded-lg border border-hairline bg-sheet px-3 py-2 font-mono text-[11px] leading-relaxed text-ink">
                {invoice.muxedAddress}
              </p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-ink-muted">
                  Varial & MetaMask Send UIs do not yet accept raw W… strings.
                  Use the Testnet buttons below or Stellar CLI 30.0.1:
                </span>
                <button
                  type="button"
                  onClick={() => copy("cli", cliCommand)}
                  className="shrink-0 text-[11px] font-medium text-ink underline hover:text-emerald-ink cursor-pointer"
                >
                  {copiedKey === "cli" ? "CLI copied" : "Copy CLI"}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6 sm:p-8">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
            >
              {errorMsg}
            </div>
          )}

          {invoice.status !== "Open" ? (
            <p className="rounded-xl bg-linen px-4 py-3 text-center text-sm font-medium text-ink-muted">
              This invoice is {invoice.status.toLowerCase()} and no longer
              accepts fixed payments.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={busyFlow !== null}
                onClick={() => runFlow("A")}
                className="btn-primary w-full py-3"
              >
                <Zap className="h-4 w-4" strokeWidth={1.75} />
                {busyFlow === "A"
                  ? "Splitting on-chain…"
                  : "Pay & Split Atomically"}
              </button>
              <button
                type="button"
                disabled={busyFlow !== null}
                onClick={() => runFlow("B")}
                className="btn-secondary w-full py-3"
              >
                <Send className="h-4 w-4" strokeWidth={1.75} />
                {busyFlow === "B"
                  ? "Sending to W……"
                  : "Send Raw W… Deposit"}
              </button>
            </div>
          )}

          <p className="text-center text-xs text-ink-subtle">
            Uses your browser-session Testnet Demo Payer (auto-funded via
            Friendbot). Zero real funds.
          </p>
        </div>
      </article>

      {receipt && (
        <section className="sheet border-emerald-200 bg-emerald-tint/60 p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-ink">
              <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />
              <h2 className="text-sm font-semibold">
                {receipt.flow === "A"
                  ? "Paid & split atomically on Testnet (Flow A)"
                  : "Raw W… deposit confirmed on Testnet (Flow B)"}
              </h2>
            </div>
            <a
              href={EXPLORER_TX_URL(receipt.txHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-ink underline"
            >
              Explorer
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
          <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-ink-muted">Transaction Hash</dt>
              <dd className="break-all font-mono text-ink">
                {shortAddr(receipt.txHash, 12, 10)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Ledger / Muxed ID</dt>
              <dd className="font-mono text-ink tabular-nums">
                Ledger {receipt.ledger} · to_muxed_id {String(invoice.id)}
              </dd>
            </div>
          </dl>
          {receipt.flow === "B" && (
            <p className="text-xs text-ink-muted">
              Funds are held by the MerchantSplitter contract. Open{" "}
              <button
                type="button"
                onClick={onBackToStudio}
                className="font-semibold text-emerald-ink underline cursor-pointer"
              >
                Merchant Studio
              </button>{" "}
              to inspect the live <code className="font-mono">to_muxed_id</code>{" "}
              event and click <strong>Settle Deposit</strong> (owner-only).
            </p>
          )}
        </section>
      )}
    </div>
  );
}
