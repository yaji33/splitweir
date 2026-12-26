import { useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import {
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  CONFIG,
  EXPLORER_ACCOUNT_URL,
  EXPLORER_CONTRACT_URL,
  EXPLORER_TX_URL,
  bpsToPercent,
  shortAddr,
  stroopsToXlm,
  xlmToStroops,
} from "../lib/config";
import {
  type InvoiceRecord,
  type MuxedDepositEvent,
  type SplitterState,
  cancelInvoice,
  createInvoice,
  deployMerchantSplitter,
  isValidPublicKey,
  settleDepositFlowB,
  sweepUnassigned,
} from "../lib/stellar";
import { SplitBar } from "./SplitBar";

interface MerchantStudioProps {
  splitterState: SplitterState | null;
  activeSplitterId: string;
  merchantKeypair: Keypair;
  payerPublicKey: string;
  deposits: MuxedDepositEvent[];
  eventsError: string | null;
  loadingState: boolean;
  loadingEvents: boolean;
  onSelectSplitter: (contractId: string) => void;
  onOpenCheckout: (invoiceId: bigint) => void;
  onRefresh: () => Promise<void>;
  onRefreshEvents: () => Promise<void>;
  onEnsureMerchantFunded: () => Promise<void>;
}

interface DraftSplit {
  recipient: string;
  percent: string;
}

export function MerchantStudio({
  splitterState,
  activeSplitterId,
  merchantKeypair,
  payerPublicKey,
  deposits,
  eventsError,
  loadingState,
  loadingEvents,
  onSelectSplitter,
  onOpenCheckout,
  onRefresh,
  onRefreshEvents,
  onEnsureMerchantFunded,
}: MerchantStudioProps) {
  const isOwner =
    splitterState?.owner === merchantKeypair.publicKey();

  const [invoiceIdInput, setInvoiceIdInput] = useState(() =>
    String(Math.floor(3000 + Math.random() * 6000))
  );
  const [memoLabel, setMemoLabel] = useState("");
  const [amountInput, setAmountInput] = useState("10");
  const [isOpenAmount, setIsOpenAmount] = useState(false);
  const [splits, setSplits] = useState<DraftSplit[]>([
    { recipient: merchantKeypair.publicKey(), percent: "70" },
    { recipient: "", percent: "30" },
  ]);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; txHash?: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedQrId, setExpandedQrId] = useState<string | null>(null);
  const [sweepOpen, setSweepOpen] = useState(false);
  const [sweepRecipient, setSweepRecipient] = useState(merchantKeypair.publicKey());
  const [sweepAmount, setSweepAmount] = useState("");

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1500);
  };

  const parsedBps = splits.map((s) => {
    const num = Number(s.percent);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : 0;
  });
  const totalBps = parsedBps.reduce((a, b) => a + b, 0);

  let previewStroops = 0n;
  if (!isOpenAmount) {
    try {
      previewStroops = xlmToStroops(amountInput);
    } catch {
      previewStroops = 0n;
    }
  }

  const handleDeployPersonal = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyAction("deploy");
    try {
      await onEnsureMerchantFunded();
      const { contractId, txHash } = await deployMerchantSplitter(merchantKeypair);
      setSplits([
        { recipient: merchantKeypair.publicKey(), percent: "80" },
        { recipient: payerPublicKey, percent: "20" },
      ]);
      setSweepRecipient(merchantKeypair.publicKey());
      onSelectSplitter(contractId);
      setStatusMsg({
        text: `Deployed your non-custodial MerchantSplitter: ${shortAddr(contractId)}`,
        txHash,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!isOwner) {
      setErrorMsg(
        "The active contract belongs to another owner. Deploy your own MerchantSplitter above to create invoices on Testnet."
      );
      return;
    }

    if (!/^\d+$/.test(invoiceIdInput.trim())) {
      setErrorMsg("Invoice ID must be a non-negative integer (u64).");
      return;
    }
    if (totalBps !== 10_000) {
      setErrorMsg(`Split percentages must total 100% (currently ${bpsToPercent(totalBps)}).`);
      return;
    }
    for (const s of splits) {
      if (!isValidPublicKey(s.recipient.trim())) {
        setErrorMsg(`Enter a valid Stellar G... address for every recipient (bad: "${s.recipient || "empty"}").`);
        return;
      }
    }

    let amountStroops = 0n;
    if (!isOpenAmount) {
      try {
        amountStroops = xlmToStroops(amountInput);
        if (amountStroops <= 0n) {
          setErrorMsg("Fixed invoice amount must be greater than 0 XLM.");
          return;
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Invalid amount.");
        return;
      }
    }

    setBusyAction("create");
    try {
      await onEnsureMerchantFunded();
      const id = BigInt(invoiceIdInput.trim());
      const { txHash, muxedAddress } = await createInvoice(
        merchantKeypair,
        activeSplitterId,
        {
          invoiceId: id,
          token: CONFIG.nativeXlmSacId,
          amountStroops,
          splits: splits.map((s, idx) => ({
            recipient: s.recipient.trim(),
            bps: parsedBps[idx],
          })),
          memoLabel,
        }
      );
      setStatusMsg({
        text: `Invoice #${id} live on Testnet · ${shortAddr(muxedAddress, 10, 8)}`,
        txHash,
      });
      setMemoLabel("");
      setInvoiceIdInput(String(Number(id) + 1));
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSettle = async (inv: InvoiceRecord) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyAction(`settle-${inv.id}`);
    try {
      await onEnsureMerchantFunded();
      const settleAmount =
        inv.amount > 0n ? inv.amount : splitterState?.balanceStroops ?? 0n;
      const { txHash } = await settleDepositFlowB(
        merchantKeypair,
        activeSplitterId,
        inv.id,
        settleAmount
      );
      setStatusMsg({
        text: `Settled ${stroopsToXlm(settleAmount)} XLM for Invoice #${inv.id} across ${inv.splits.length} recipient(s).`,
        txHash,
      });
      await Promise.all([onRefresh(), onRefreshEvents()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async (inv: InvoiceRecord) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyAction(`cancel-${inv.id}`);
    try {
      await onEnsureMerchantFunded();
      const { txHash } = await cancelInvoice(
        merchantKeypair,
        activeSplitterId,
        inv.id
      );
      setStatusMsg({ text: `Cancelled Invoice #${inv.id}.`, txHash });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSweep = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!isValidPublicKey(sweepRecipient.trim())) {
      setErrorMsg("Enter a valid G... recipient address for sweeping.");
      return;
    }
    let amt: bigint;
    try {
      amt = xlmToStroops(sweepAmount);
      if (amt <= 0n) throw new Error("Amount must be positive.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Invalid sweep amount.");
      return;
    }
    setBusyAction("sweep");
    try {
      await onEnsureMerchantFunded();
      const { txHash } = await sweepUnassigned(
        merchantKeypair,
        activeSplitterId,
        CONFIG.nativeXlmSacId,
        sweepRecipient,
        amt
      );
      setStatusMsg({
        text: `Swept ${stroopsToXlm(amt)} XLM to ${shortAddr(sweepRecipient)}.`,
        txHash,
      });
      setSweepAmount("");
      setSweepOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const demoSplitterActive =
    activeSplitterId === CONFIG.demoSplitterContractId;

  return (
    <div className="space-y-6">
      <section className="sheet p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-ink">
                Merchant Studio
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  isOwner
                    ? "bg-emerald-tint text-emerald-ink"
                    : "bg-linen text-ink-muted"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                {isOwner ? "You own this splitter" : "Read-only demo splitter"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                Splitter
                <a
                  href={EXPLORER_CONTRACT_URL(activeSplitterId)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-ink hover:text-emerald-ink underline"
                >
                  {shortAddr(activeSplitterId, 8, 6)}
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                </a>
              </span>
              {splitterState && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    Owner
                    <a
                      href={EXPLORER_ACCOUNT_URL(splitterState.owner)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-ink hover:text-emerald-ink underline"
                    >
                      {shortAddr(splitterState.owner, 6, 5)}
                    </a>
                  </span>
                  <span className="tabular-nums">
                    Held balance{" "}
                    <strong className="font-mono font-semibold text-ink">
                      {stroopsToXlm(splitterState.balanceStroops)} XLM
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!demoSplitterActive && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onSelectSplitter(CONFIG.demoSplitterContractId)}
              >
                View Demo Splitter
              </button>
            )}
            <button
              type="button"
              className="btn-primary"
              disabled={busyAction !== null}
              onClick={handleDeployPersonal}
            >
              <Rocket className="h-4 w-4" strokeWidth={1.75} />
              {busyAction === "deploy"
                ? "Deploying…"
                : "Deploy My Own Splitter"}
            </button>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss error"
            className="shrink-0 p-0.5 hover:opacity-75 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-tint px-4 py-3 text-sm text-emerald-ink"
        >
          <span>{statusMsg.text}</span>
          {statusMsg.txHash && (
            <a
              href={EXPLORER_TX_URL(statusMsg.txHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs font-semibold underline"
            >
              View tx {shortAddr(statusMsg.txHash, 6, 6)}
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="sheet p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">
              Create Split Invoice
            </h2>
            <button
              type="button"
              className="text-xs font-medium text-emerald-ink underline cursor-pointer"
              onClick={() =>
                setSplits([
                  { recipient: merchantKeypair.publicKey(), percent: "75" },
                  { recipient: payerPublicKey, percent: "25" },
                ])
              }
            >
              Fill demo recipients
            </button>
          </div>

          {!isOwner && (
            <p className="mb-4 rounded-lg border border-hairline bg-parchment px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
              You are viewing the pre-seeded Testnet demo contract. Click{" "}
              <strong className="text-ink">Deploy My Own Splitter</strong> above
              to deploy a personal non-custodial contract via the Factory and
              issue live invoices.
            </p>
          )}

          <form onSubmit={handleCreateInvoice} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="inv-id"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Invoice ID (u64)
                </label>
                <input
                  id="inv-id"
                  className="input-field font-mono tabular-nums"
                  value={invoiceIdInput}
                  onChange={(e) => setInvoiceIdInput(e.target.value)}
                  placeholder="3001"
                />
              </div>
              <div>
                <label
                  htmlFor="inv-amount"
                  className="mb-1 flex items-center justify-between text-xs font-medium text-ink-muted"
                >
                  <span>Amount (XLM)</span>
                  <label className="inline-flex items-center gap-1 font-normal cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isOpenAmount}
                      onChange={(e) => setIsOpenAmount(e.target.checked)}
                    />
                    Open
                  </label>
                </label>
                <input
                  id="inv-amount"
                  className="input-field font-mono tabular-nums"
                  value={isOpenAmount ? "0" : amountInput}
                  disabled={isOpenAmount}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="10"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="inv-label"
                className="mb-1 block text-xs font-medium text-ink-muted"
              >
                Label
              </label>
              <input
                id="inv-label"
                className="input-field"
                value={memoLabel}
                onChange={(e) => setMemoLabel(e.target.value)}
                placeholder="Landing page retainer"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">
                  Auto-Split Recipients
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    totalBps === 10_000 ? "text-emerald-ink" : "text-crimson-ink"
                  }`}
                >
                  {bpsToPercent(totalBps)} / 100%
                </span>
              </div>

              {splits.map((s, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    className="input-field min-w-0 flex-1 font-mono text-xs"
                    placeholder="G… recipient address"
                    value={s.recipient}
                    onChange={(e) => {
                      const next = [...splits];
                      next[idx] = { ...next[idx], recipient: e.target.value };
                      setSplits(next);
                    }}
                  />
                  <input
                    className="input-field w-20 shrink-0 text-right font-mono text-xs tabular-nums"
                    placeholder="%"
                    value={s.percent}
                    onChange={(e) => {
                      const next = [...splits];
                      next[idx] = { ...next[idx], percent: e.target.value };
                      setSplits(next);
                    }}
                  />
                  {splits.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSplits(splits.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove split row"
                      className="rounded-lg p-2 text-ink-subtle hover:bg-linen hover:text-crimson-ink cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              ))}

              {splits.length < 10 && (
                <button
                  type="button"
                  onClick={() =>
                    setSplits([...splits, { recipient: "", percent: "0" }])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Add recipient
                </button>
              )}
            </div>

            <SplitBar
              splits={splits.map((s, idx) => ({
                recipient: s.recipient || `Recipient ${idx + 1}`,
                bps: parsedBps[idx],
              }))}
              totalStroops={previewStroops}
              compact
            />

            <button
              type="submit"
              disabled={!isOwner || busyAction !== null}
              className="btn-primary w-full"
            >
              {busyAction === "create"
                ? "Publishing on Testnet…"
                : "Create On-Chain Invoice"}
            </button>
          </form>
        </section>

        <div className="space-y-6 lg:col-span-7">
          <section className="sheet p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-ink">
                On-Chain Invoices
              </h2>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loadingState}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingState ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                />
                Refresh
              </button>
            </div>

            {!splitterState || splitterState.invoices.length === 0 ? (
              <p className="rounded-lg border border-dashed border-hairline-strong py-8 text-center text-sm text-ink-muted">
                {loadingState
                  ? "Reading invoices from Stellar Testnet…"
                  : "No invoices created on this splitter yet."}
              </p>
            ) : (
              <ul className="divide-y divide-hairline">
                {splitterState.invoices.map((inv) => {
                  const canSettle =
                    isOwner &&
                    inv.status === "Open" &&
                    splitterState.balanceStroops >=
                      (inv.amount > 0n ? inv.amount : 1n);
                  const qrOpen = expandedQrId === String(inv.id);

                  return (
                    <li key={String(inv.id)} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-ink-muted tabular-nums">
                              #{String(inv.id)}
                            </span>
                            <span className="text-sm font-semibold text-ink">
                              {inv.memoLabel}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                inv.status === "Paid"
                                  ? "bg-emerald-tint text-emerald-ink"
                                  : inv.status === "Cancelled"
                                  ? "bg-linen text-ink-muted"
                                  : "bg-amber-tint text-amber-ink"
                              }`}
                            >
                              {inv.status}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                            <span className="font-mono text-ink">
                              {shortAddr(inv.muxedAddress, 11, 8)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                copyText(`w-${inv.id}`, inv.muxedAddress)
                              }
                              className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                            >
                              {copiedId === `w-${inv.id}` ? (
                                <Check className="h-3.5 w-3.5 text-emerald-ink" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              Copy W…
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedQrId(qrOpen ? null : String(inv.id))
                              }
                              className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              QR
                            </button>
                          </div>
                          <p className="text-xs text-ink-muted tabular-nums">
                            {inv.splits
                              .map((s) => bpsToPercent(s.bps))
                              .join(" / ")}{" "}
                            split ·{" "}
                            {inv.paymentCount > 0
                              ? `${stroopsToXlm(inv.totalPaid)} XLM received (${inv.paymentCount} payment${inv.paymentCount > 1 ? "s" : ""})`
                              : "Awaiting payment"}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                          <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                            {inv.amount > 0n
                              ? `${stroopsToXlm(inv.amount)} XLM`
                              : "Open amount"}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenCheckout(inv.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-hairline-strong px-3 py-1 text-xs font-semibold text-ink hover:bg-linen cursor-pointer"
                            >
                              Checkout
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                            {canSettle && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleSettle(inv)}
                                className="rounded-full bg-emerald-ink px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-ink-hover cursor-pointer"
                              >
                                {busyAction === `settle-${inv.id}`
                                  ? "Settling…"
                                  : "Settle Deposit"}
                              </button>
                            )}
                            {isOwner && inv.status === "Open" && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleCancel(inv)}
                                className="text-xs font-medium text-ink-subtle hover:text-crimson-ink cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {qrOpen && (
                        <div className="mt-3 flex flex-col items-start gap-4 rounded-xl border border-hairline bg-parchment p-4 sm:flex-row sm:items-center">
                          <div className="rounded-lg bg-sheet p-2 border border-hairline">
                            <QRCodeSVG value={inv.muxedAddress} size={96} />
                          </div>
                          <div className="min-w-0 space-y-1 text-xs">
                            <p className="font-medium text-ink">
                              CAP-84 Muxed Deposit Address (69 chars)
                            </p>
                            <p className="break-all font-mono text-[11px] text-ink-muted">
                              {inv.muxedAddress}
                            </p>
                            <p className="text-ink-subtle">
                              No memo required. Send via Stellar CLI 30.0.1 or
                              SDK 17.4.0.
                            </p>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="sheet p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-emerald-ink" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-ink">
                  CAP-84 Deposit Events (to_muxed_id)
                </h2>
              </div>
              <div className="flex items-center gap-3">
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setSweepOpen((v) => !v)}
                    className="text-xs font-medium text-ink-muted hover:text-ink underline cursor-pointer"
                  >
                    {sweepOpen ? "Hide sweep" : "Sweep unassigned"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRefreshEvents}
                  disabled={loadingEvents}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      loadingEvents ? "animate-spin" : ""
                    }`}
                    strokeWidth={1.75}
                  />
                  Scan RPC
                </button>
              </div>
            </div>

            {sweepOpen && isOwner && (
              <form
                onSubmit={handleSweep}
                className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-hairline bg-parchment p-3 sm:grid-cols-12"
              >
                <input
                  className="input-field font-mono text-xs sm:col-span-6"
                  placeholder="G… recovery recipient"
                  value={sweepRecipient}
                  onChange={(e) => setSweepRecipient(e.target.value)}
                />
                <input
                  className="input-field font-mono text-xs tabular-nums sm:col-span-3"
                  placeholder="XLM amount"
                  value={sweepAmount}
                  onChange={(e) => setSweepAmount(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="btn-secondary text-xs sm:col-span-3"
                >
                  {busyAction === "sweep" ? "Sweeping…" : "Sweep"}
                </button>
              </form>
            )}

            {eventsError && (
              <p
                role="alert"
                className="mb-3 rounded-lg border border-red-200 bg-crimson-tint px-3 py-2 text-xs text-crimson-ink"
              >
                RPC event scan failed: {eventsError}
              </p>
            )}

            {deposits.length === 0 ? (
              <p className="py-4 text-xs text-ink-muted">
                {loadingEvents
                  ? "Scanning recent Testnet ledgers via getEvents…"
                  : "No muxed transfer events found in the recent Testnet lookback window."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline text-ink-muted">
                      <th className="py-2 pr-3 font-medium">Muxed ID</th>
                      <th className="py-2 pr-3 font-medium">From</th>
                      <th className="py-2 pr-3 text-right font-medium">
                        Amount
                      </th>
                      <th className="py-2 text-right font-medium">Tx</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {deposits.map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-ink tabular-nums">
                          #{ev.muxedId}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-ink-muted">
                          {shortAddr(ev.from, 6, 5)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-medium text-ink tabular-nums">
                          {stroopsToXlm(ev.amountStroops)} XLM
                        </td>
                        <td className="py-2.5 text-right">
                          <a
                            href={EXPLORER_TX_URL(ev.txHash)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-emerald-ink underline"
                          >
                            {shortAddr(ev.txHash, 5, 4)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
