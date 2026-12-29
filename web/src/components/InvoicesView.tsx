import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowsClockwise,
  Broom,
  Check,
  DownloadSimple,
  LinkSimple,
  Plus,
  QrCode,
  RocketLaunch,
  SealCheck,
  Vault,
} from "@phosphor-icons/react";
import { QRCodeSVG } from "qrcode.react";
import {
  CONFIG,
  EXPLORER_ACCOUNT_URL,
  EXPLORER_CONTRACT_URL,
  EXPLORER_TX_URL,
  bpsToPercent,
  formatExpiry,
  formatTokenAmount,
  getTokenInfo,
  parseTokenAmount,
  shortAddr,
} from "../lib/config";
import {
  type InvoiceRecord,
  type MuxedDepositEvent,
  type SplitterState,
  type WalletSigner,
  cancelInvoice,
  isValidPublicKey,
  settleDepositFlowB,
  sweepUnassigned,
} from "../lib/stellar";
import { buildInvoicesCsv, downloadCsv } from "../lib/export";
import { cn } from "../lib/cn";
import { ContractPrismIcon, LedgerStreamIcon, SplitFlowIcon } from "./ui/Icons";
import { AddressChip, Button, INPUT_CLASSES, StatusDot, Tooltip } from "./ui/Primitives";
import { DashboardSkeleton } from "./ui/Skeletons";
import { PayoutFlowGraph } from "./PayoutFlowGraph";
import { ReceiptModal } from "./ReceiptModal";

const BAR_COLORS = ["#14b8a6", "#38bdf8", "#f59e0b", "#a78bfa", "#fb7185", "#34d399"];

type InvoiceFilter = "all" | "open" | "paid";

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86_400)}d ago`;
}

interface InvoicesViewProps {
  splitterState: SplitterState | null;
  activeSplitterId: string;
  merchantSigner: WalletSigner;
  signerMode: "wallet" | "demo";
  walletName: string;
  isWrongNetwork: boolean;
  deposits: MuxedDepositEvent[];
  eventsError: string | null;
  loadingState: boolean;
  loadingEvents: boolean;
  onOpenInvoice: (invoiceId: bigint) => void;
  onSelectSplitter: (id: string) => void;
  onCreateNew: () => void;
  onDeployOwn: () => void;
  onRefresh: () => Promise<void>;
  onRefreshEvents: () => Promise<void>;
  onEnsureMerchantFunded: () => Promise<void>;
}

export function InvoicesView({
  splitterState,
  activeSplitterId,
  merchantSigner,
  signerMode,
  walletName,
  isWrongNetwork,
  deposits,
  eventsError,
  loadingState,
  loadingEvents,
  onOpenInvoice,
  onSelectSplitter,
  onCreateNew,
  onDeployOwn,
  onRefresh,
  onRefreshEvents,
  onEnsureMerchantFunded,
}: InvoicesViewProps) {
  const isOwner = splitterState?.owner === merchantSigner.publicKey;
  const [filter, setFilter] = useState<InvoiceFilter>("all");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; txHash?: string; error?: boolean } | null>(null);
  const [qrId, setQrId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [sweepOpen, setSweepOpen] = useState(false);
  const [sweepRecipient, setSweepRecipient] = useState(merchantSigner.publicKey);
  const [sweepAmount, setSweepAmount] = useState("");
  const [sweepToken, setSweepToken] = useState<string>(CONFIG.nativeXlmSacId);
  const [receiptTarget, setReceiptTarget] = useState<{
    invoice: InvoiceRecord;
    deposit: MuxedDepositEvent;
  } | null>(null);

  if (loadingState && !splitterState) {
    return <DashboardSkeleton />;
  }

  const allInvoices = splitterState?.invoices ?? [];
  const totalCount = allInvoices.length;
  const openCount = allInvoices.filter((i) => i.status === "Open").length;
  const paidCount = allInvoices.filter((i) => i.status === "Paid").length;
  const paidRatio = totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 0;

  const filteredInvoices = allInvoices.filter((inv) => {
    if (filter === "open") return inv.status === "Open";
    if (filter === "paid") return inv.status === "Paid";
    return true;
  });

  const routedBySymbol = new Map<string, bigint>();
  for (const inv of allInvoices) {
    if (inv.totalPaid > 0n) {
      const sym = getTokenInfo(inv.token).symbol;
      routedBySymbol.set(sym, (routedBySymbol.get(sym) ?? 0n) + inv.totalPaid);
    }
  }
  const routedSummary =
    routedBySymbol.size === 0
      ? "0 XLM"
      : Array.from(routedBySymbol.entries())
          .map(([sym, amt]) => `${formatTokenAmount(amt)} ${sym}`)
          .join(" · ");

  const heldEntries = Object.entries(splitterState?.tokenBalances ?? {}).filter(
    ([, bal]) => bal > 0n
  );
  const heldSummary =
    heldEntries.length === 0
      ? "0 XLM"
      : heldEntries
          .map(([id, bal]) => `${formatTokenAmount(bal)} ${getTokenInfo(id).symbol}`)
          .join(" · ");

  const copyPayLink = async (invoiceId: bigint) => {
    const url = new URL(window.location.origin);
    url.searchParams.set("splitter", activeSplitterId);
    url.searchParams.set("invoice", String(invoiceId));
    url.searchParams.set("mode", "pay");
    await navigator.clipboard.writeText(url.toString());
    const key = String(invoiceId);
    setCopiedLinkId(key);
    setTimeout(() => setCopiedLinkId((prev) => (prev === key ? null : prev)), 1400);
  };

  const handleSettle = async (inv: InvoiceRecord) => {
    setNotice(null);
    if (signerMode === "wallet" && isWrongNetwork) {
      setNotice({ text: `Switch ${walletName} to Stellar Testnet before signing.`, error: true });
      return;
    }
    setBusyAction(`settle-${inv.id}`);
    try {
      if (signerMode === "demo") await onEnsureMerchantFunded();
      const tokenBal =
        splitterState?.tokenBalances[inv.token] ??
        (inv.token === CONFIG.nativeXlmSacId ? splitterState?.balanceStroops ?? 0n : 0n);
      const amount = inv.amount > 0n ? inv.amount : tokenBal;
      const sym = getTokenInfo(inv.token).symbol;
      const { txHash } = await settleDepositFlowB(merchantSigner, activeSplitterId, inv.id, amount);
      setNotice({ text: `Settled ${formatTokenAmount(amount)} ${sym} for #${inv.id}`, txHash });
      await Promise.all([onRefresh(), onRefreshEvents()]);
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async (inv: InvoiceRecord) => {
    setNotice(null);
    if (signerMode === "wallet" && isWrongNetwork) {
      setNotice({ text: `Switch ${walletName} to Stellar Testnet before signing.`, error: true });
      return;
    }
    setBusyAction(`cancel-${inv.id}`);
    try {
      if (signerMode === "demo") await onEnsureMerchantFunded();
      const { txHash } = await cancelInvoice(merchantSigner, activeSplitterId, inv.id);
      setNotice({ text: `Cancelled #${inv.id}`, txHash });
      await onRefresh();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSweep = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (signerMode === "wallet" && isWrongNetwork) {
      setNotice({ text: `Switch ${walletName} to Stellar Testnet before signing.`, error: true });
      return;
    }
    if (!isValidPublicKey(sweepRecipient.trim())) {
      setNotice({ text: "Enter a valid G… recipient.", error: true });
      return;
    }
    let amt: bigint;
    try {
      amt = parseTokenAmount(sweepAmount);
      if (amt <= 0n) throw new Error("Amount must be greater than 0.");
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "Invalid amount.", error: true });
      return;
    }
    setBusyAction("sweep");
    try {
      if (signerMode === "demo") await onEnsureMerchantFunded();
      const { txHash } = await sweepUnassigned(
        merchantSigner,
        activeSplitterId,
        sweepToken,
        sweepRecipient,
        amt
      );
      setNotice({
        text: `Swept ${formatTokenAmount(amt)} ${getTokenInfo(sweepToken).symbol}`,
        txHash,
      });
      setSweepAmount("");
      setSweepOpen(false);
      await onRefresh();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Dashboard
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <AddressChip
              value={activeSplitterId}
              href={EXPLORER_CONTRACT_URL(activeSplitterId)}
            />
            {splitterState && (
              <AddressChip
                value={splitterState.owner}
                label={`Owner ${shortAddr(splitterState.owner, 4, 4)}`}
                href={EXPLORER_ACCOUNT_URL(splitterState.owner)}
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSplitterId !== CONFIG.demoSplitterContractId && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onSelectSplitter(CONFIG.demoSplitterContractId)}
            >
              Demo splitter
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={!splitterState || totalCount === 0}
            onClick={() => {
              if (!splitterState) return;
              const csv = buildInvoicesCsv(activeSplitterId, splitterState.invoices, deposits);
              downloadCsv(`splitweir-${shortAddr(activeSplitterId, 5, 4)}.csv`, csv);
            }}
          >
            <DownloadSimple className="h-3.5 w-3.5" weight="bold" />
            Export CSV
          </Button>
          <Button size="sm" variant="secondary" loading={loadingState} onClick={onRefresh}>
            <ArrowsClockwise className="h-3.5 w-3.5" weight="bold" />
            Refresh
          </Button>
          {isOwner ? (
            <Button size="sm" variant="primary" onClick={onCreateNew}>
              <Plus className="h-3.5 w-3.5" weight="bold" />
              New invoice
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={onDeployOwn}>
              <RocketLaunch className="h-3.5 w-3.5" weight="duotone" />
              Deploy yours
            </Button>
          )}
        </div>
      </div>

      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="surface-stage rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
              Total routed
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-500/12 text-teal-300">
              <SplitFlowIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 truncate font-mono text-2xl font-semibold text-white tabular-nums">
            {routedSummary}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Atomic non-custodial volume
          </div>
        </div>

        <div className="surface-stage rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
              Invoices
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/12 text-sky-300">
              <SealCheck className="h-4 w-4" weight="duotone" />
            </span>
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {paidCount}{" "}
            <span className="text-xs font-normal text-zinc-500">paid / {totalCount} total</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-400 to-sky-400 transition-all duration-500"
              style={{ width: `${paidRatio}%` }}
            />
          </div>
          <div className="mt-1.5 text-[11px] text-zinc-500 tabular-nums">
            {openCount} open · {paidRatio}% settled
          </div>
        </div>

        <Tooltip
          align="right"
          content="Unsettled Flow B deposits currently sitting in this contract."
          className="w-full"
        >
          <div
            className={cn(
              "surface-stage w-full cursor-help rounded-2xl p-5",
              heldEntries.length > 0 &&
                "bg-gradient-to-br from-teal-500/14 via-surface to-surface shadow-[inset_0_1px_0_rgba(94,234,212,0.22),0_20px_50px_-18px_rgba(20,184,166,0.28)]"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                Held in contract
              </span>
              <span
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-xl",
                  heldEntries.length > 0
                    ? "bg-teal-400/18 text-teal-200"
                    : "bg-white/[0.06] text-zinc-400"
                )}
              >
                <Vault className="h-4 w-4" weight="duotone" />
              </span>
            </div>
            <div
              className={cn(
                "mt-2 truncate font-mono text-2xl font-semibold tabular-nums",
                heldEntries.length > 0 ? "text-teal-200" : "text-white"
              )}
            >
              {heldSummary}
            </div>
            <div className={cn("mt-1 text-[11px]", heldEntries.length > 0 ? "text-teal-300/90" : "text-zinc-500")}>
              {heldEntries.length > 0 ? "Permissionless settle ready" : "Zero balance held"}
            </div>
          </div>
        </Tooltip>
      </section>

      {notice && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs ${
            notice.error
              ? "bg-rose-500/12 text-rose-200"
              : "bg-teal-500/14 text-teal-100"
          }`}
        >
          <span>{notice.text}</span>
          {notice.txHash && (
            <AddressChip value={notice.txHash} href={EXPLORER_TX_URL(notice.txHash)} />
          )}
        </div>
      )}

      <PayoutFlowGraph invoices={allInvoices} onOpenInvoice={onOpenInvoice} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="surface-stage rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1">
            <h2 className="text-sm font-medium text-zinc-100">Invoices</h2>
            <div className="flex items-center gap-1 rounded-full bg-black/25 p-0.5">
              {(["all", "open", "paid"] as InvoiceFilter[]).map((item) => {
                const active = filter === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setFilter(item)}
                    className={cn(
                      "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition-colors",
                      active ? "bg-white/[0.12] text-white" : "text-zinc-400 hover:text-zinc-200"
                    )}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredInvoices.length === 0 ? (
            <p className="rounded-xl bg-black/20 p-8 text-center text-xs text-zinc-500">
              No {filter === "all" ? "" : `${filter} `}invoices on this splitter yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredInvoices.map((inv) => {
                const tokenBal =
                  splitterState?.tokenBalances[inv.token] ??
                  (inv.token === CONFIG.nativeXlmSacId ? splitterState?.balanceStroops ?? 0n : 0n);
                const invSymbol = getTokenInfo(inv.token).symbol;
                const expiry = formatExpiry(inv.expiresAt);
                const canSettle =
                  inv.status === "Open" &&
                  !(expiry?.expired ?? false) &&
                  tokenBal >= (inv.amount > 0n ? inv.amount : 1n);
                const showQr = qrId === String(inv.id);
                const latestDeposit = deposits.find((ev) => ev.muxedId === String(inv.id));
                const hasContractRecipient = inv.splits.some((s) => s.recipient.startsWith("C"));
                const paidRel = latestDeposit ? formatRelativeTime(latestDeposit.createdAt) : "";
                const amountHeadline =
                  inv.amount > 0n
                    ? `${formatTokenAmount(inv.amount)} ${invSymbol}`
                    : `${formatTokenAmount(inv.totalPaid)} ${invSymbol}`;
                const amountSubline =
                  inv.amount > 0n
                    ? inv.status === "Paid"
                      ? paidRel
                        ? `Paid · ${paidRel}`
                        : "Paid"
                      : inv.totalPaid > 0n
                      ? `${formatTokenAmount(inv.totalPaid)} collected`
                      : "Fixed · unpaid"
                    : inv.paymentCount > 0
                    ? `Collected · ${inv.paymentCount} ${inv.paymentCount === 1 ? "tx" : "txs"}`
                    : "Open amount";
                const linkCopied = copiedLinkId === String(inv.id);

                return (
                  <div
                    key={String(inv.id)}
                    onClick={() => onOpenInvoice(inv.id)}
                    className="surface-tile cursor-pointer rounded-2xl p-4 transition-colors hover:bg-elevated"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-zinc-500 tabular-nums">
                            #{String(inv.id)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenInvoice(inv.id);
                            }}
                            className="cursor-pointer text-left text-sm font-medium text-zinc-100 transition-colors hover:text-teal-300"
                          >
                            {inv.memoLabel}
                          </button>
                          <StatusDot status={inv.status} />
                          {hasContractRecipient && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-sky-300">
                              <ContractPrismIcon className="h-2.5 w-2.5" />
                              Nested
                            </span>
                          )}
                          {expiry && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                expiry.expired
                                  ? "bg-rose-500/15 text-rose-300"
                                  : "bg-white/[0.06] text-zinc-400"
                              }`}
                            >
                              {expiry.text}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {inv.splits.map((s, i) => {
                            const color = BAR_COLORS[i % BAR_COLORS.length];
                            const label = s.role?.trim() || shortAddr(s.recipient, 4, 3);
                            return (
                              <span
                                key={i}
                                style={{
                                  backgroundColor: `${color}18`,
                                  color,
                                }}
                                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
                              >
                                {label} {bpsToPercent(s.bps)}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col sm:items-end">
                        <span className="font-mono text-sm font-semibold text-white tabular-nums">
                          {amountHeadline}
                        </span>
                        <span className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
                          {amountSubline}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex h-1 w-full overflow-hidden rounded-full bg-black/30">
                      {inv.splits.map((s, i) => (
                        <div
                          key={i}
                          title={`${s.role?.trim() || shortAddr(s.recipient, 4, 4)} · ${bpsToPercent(s.bps)}`}
                          style={{
                            width: `${s.bps / 100}%`,
                            backgroundColor: BAR_COLORS[i % BAR_COLORS.length],
                          }}
                          className="h-full first:rounded-l-full last:rounded-r-full"
                        />
                      ))}
                    </div>

                    <div
                      className="mt-3 flex flex-wrap items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        <AddressChip
                          value={inv.muxedAddress}
                          head={6}
                          tail={4}
                          className="px-2 py-0.5 text-[10px]"
                        />
                        <button
                          type="button"
                          onClick={() => setQrId(showQr ? null : String(inv.id))}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-white/[0.06] text-zinc-300 transition-colors hover:bg-white/[0.12] hover:text-teal-300"
                          aria-label="Toggle QR"
                        >
                          <QrCode className="h-3.5 w-3.5" weight="duotone" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {inv.status === "Open" && latestDeposit && (
                          <Tooltip align="right" content="Open printable verifiable payment receipt.">
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Receipt for #${inv.id}`}
                              onClick={() =>
                                setReceiptTarget({ invoice: inv, deposit: latestDeposit })
                              }
                            >
                              <SealCheck className="h-3.5 w-3.5 text-teal-300" weight="duotone" />
                            </Button>
                          </Tooltip>
                        )}
                        {canSettle && (
                          <Tooltip
                            align="right"
                            content="Permissionless: anyone can settle a funded Flow B deposit to its locked on-chain recipients."
                          >
                            <Button
                              size="sm"
                              variant="primary"
                              loading={busyAction === `settle-${inv.id}`}
                              disabled={busyAction !== null}
                              onClick={() => handleSettle(inv)}
                            >
                              Settle
                            </Button>
                          </Tooltip>
                        )}
                        {isOwner && inv.status === "Open" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busyAction === `cancel-${inv.id}`}
                            disabled={busyAction !== null}
                            onClick={() => handleCancel(inv)}
                          >
                            Cancel
                          </Button>
                        )}
                        {inv.status === "Open" ? (
                          <Tooltip
                            align="right"
                            content="Copy hosted client checkout link (?mode=pay)"
                          >
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void copyPayLink(inv.id)}
                            >
                              {linkCopied ? (
                                <Check className="h-3.5 w-3.5 text-teal-400" weight="bold" />
                              ) : (
                                <LinkSimple className="h-3.5 w-3.5" weight="bold" />
                              )}
                              {linkCopied ? "Copied" : "Copy link"}
                            </Button>
                          </Tooltip>
                        ) : (
                          inv.status === "Paid" &&
                          latestDeposit && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setReceiptTarget({ invoice: inv, deposit: latestDeposit })
                              }
                            >
                              <SealCheck className="h-3.5 w-3.5 text-teal-300" weight="duotone" />
                              View receipt
                            </Button>
                          )
                        )}
                      </div>
                    </div>

                    <AnimatePresence>
                      {showQr && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="mt-3 flex flex-col items-start gap-4 rounded-xl bg-black/30 p-3.5 sm:flex-row sm:items-center">
                            <div className="rounded-lg bg-white p-2">
                              <QRCodeSVG value={inv.muxedAddress} size={80} />
                            </div>
                            <p className="break-all font-mono text-[11px] text-zinc-400">
                              {inv.muxedAddress}
                            </p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="surface-stage rounded-2xl p-4 sm:p-5 lg:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1">
            <Tooltip
              align="left"
              content="Protocol 30 SAC to_muxed_id transfer events tagging each incoming deposit with its invoice ID."
            >
              <div tabIndex={0} className="flex cursor-help items-center gap-2">
                <LedgerStreamIcon className="h-4 w-4 text-teal-400" />
                <h2 className="text-sm font-medium text-zinc-100">
                  Live settlements
                </h2>
              </div>
            </Tooltip>
            <div className="flex items-center gap-1.5">
              {isOwner && (
                <Tooltip
                  align="right"
                  content="Owner safety valve to recover unassigned tokens sent without a valid invoice."
                >
                  <Button size="sm" variant="ghost" onClick={() => setSweepOpen((v) => !v)}>
                    <Broom className="h-3.5 w-3.5" weight="duotone" />
                    Sweep
                  </Button>
                </Tooltip>
              )}
              <Button size="sm" variant="secondary" loading={loadingEvents} onClick={onRefreshEvents}>
                Scan
              </Button>
            </div>
          </div>

          <AnimatePresence>
            {sweepOpen && isOwner && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={handleSweep}
                className="mb-3 space-y-2 overflow-hidden rounded-xl bg-black/25 p-3"
              >
                <div className="flex gap-2">
                  <div className="flex h-9 shrink-0 items-center gap-0.5 rounded-xl bg-black/30 p-0.5">
                    {[
                      { id: CONFIG.nativeXlmSacId, label: "XLM" },
                      { id: CONFIG.testnetUsdcSacId, label: "USDC" },
                    ].map((opt) => {
                      const active = sweepToken === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSweepToken(opt.id)}
                          className={cn(
                            "h-full cursor-pointer rounded-lg px-2.5 font-mono text-xs font-medium transition-colors",
                            active
                              ? "bg-white/[0.12] text-white"
                              : "text-zinc-400 hover:text-zinc-200"
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    className={cn(INPUT_CLASSES, "h-9 flex-1 font-mono text-xs tabular-nums")}
                    placeholder="Amount"
                    value={sweepAmount}
                    onChange={(e) => setSweepAmount(e.target.value)}
                  />
                </div>
                <input
                  className={cn(INPUT_CLASSES, "h-9 font-mono text-xs")}
                  placeholder="G… recovery address"
                  value={sweepRecipient}
                  onChange={(e) => setSweepRecipient(e.target.value)}
                />
                <Button type="submit" size="sm" variant="primary" className="w-full" loading={busyAction === "sweep"}>
                  Sweep unassigned
                </Button>
              </motion.form>
            )}
          </AnimatePresence>

          {eventsError && (
            <p className="mb-3 rounded-xl bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
              {eventsError}
            </p>
          )}

          {deposits.length === 0 ? (
            <p className="rounded-xl bg-black/20 px-4 py-6 text-center text-xs text-zinc-500">
              {loadingEvents
                ? "Scanning last 9,500 Testnet ledgers…"
                : "No recent muxed deposit events in this window."}
            </p>
          ) : (
            <div className="space-y-2">
              {deposits.map((ev) => {
                const relTime = formatRelativeTime(ev.createdAt);
                const matchingInv = allInvoices.find((i) => String(i.id) === ev.muxedId);
                return (
                  <div
                    key={ev.id}
                    className="surface-tile flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs transition-colors hover:bg-elevated"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="shrink-0 rounded-md bg-teal-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-300 tabular-nums">
                          #{ev.muxedId}
                        </span>
                        {matchingInv && (
                          <span className="truncate text-[11px] font-medium text-zinc-200">
                            {matchingInv.memoLabel}
                          </span>
                        )}
                      </div>
                      <div className="truncate font-mono text-[10px] text-zinc-500 tabular-nums">
                        {shortAddr(ev.from, 5, 4)} · L{ev.ledger}
                        {relTime ? ` · ${relTime}` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                        +{formatTokenAmount(ev.amountStroops)} {getTokenInfo(ev.tokenId).symbol}
                      </span>
                      <div className="flex items-center gap-1">
                        {matchingInv && (
                          <button
                            type="button"
                            aria-label={`View receipt for invoice ${ev.muxedId}`}
                            onClick={() =>
                              setReceiptTarget({ invoice: matchingInv, deposit: ev })
                            }
                            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md bg-white/[0.06] text-zinc-300 transition-colors hover:bg-white/[0.12] hover:text-teal-300"
                          >
                            <SealCheck className="h-3 w-3 text-teal-300" weight="duotone" />
                          </button>
                        )}
                        <AddressChip
                          value={ev.txHash}
                          href={EXPLORER_TX_URL(ev.txHash)}
                          head={4}
                          tail={4}
                          className="px-1.5 py-0.5 text-[10px]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {receiptTarget && (
        <ReceiptModal
          open={true}
          onClose={() => setReceiptTarget(null)}
          splitterId={activeSplitterId}
          invoice={receiptTarget.invoice}
          txHash={receiptTarget.deposit.txHash}
          ledger={receiptTarget.deposit.ledger}
          amountStroops={receiptTarget.deposit.amountStroops}
          payer={receiptTarget.deposit.from}
        />
      )}
    </div>
  );
}
