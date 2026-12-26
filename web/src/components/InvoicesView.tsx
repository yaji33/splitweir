import { useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowsClockwise,
  Broadcast,
  Broom,
  QrCode,
} from "@phosphor-icons/react";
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
  isValidPublicKey,
  settleDepositFlowB,
  sweepUnassigned,
} from "../lib/stellar";
import { cn } from "../lib/cn";
import { AddressChip, Button, INPUT_CLASSES, StatusDot, Tooltip } from "./ui/Primitives";

interface InvoicesViewProps {
  splitterState: SplitterState | null;
  activeSplitterId: string;
  merchantKeypair: Keypair;
  deposits: MuxedDepositEvent[];
  eventsError: string | null;
  loadingState: boolean;
  loadingEvents: boolean;
  onOpenInvoice: (invoiceId: bigint) => void;
  onSelectSplitter: (id: string) => void;
  onRefresh: () => Promise<void>;
  onRefreshEvents: () => Promise<void>;
  onEnsureMerchantFunded: () => Promise<void>;
}

export function InvoicesView({
  splitterState,
  activeSplitterId,
  merchantKeypair,
  deposits,
  eventsError,
  loadingState,
  loadingEvents,
  onOpenInvoice,
  onSelectSplitter,
  onRefresh,
  onRefreshEvents,
  onEnsureMerchantFunded,
}: InvoicesViewProps) {
  const isOwner = splitterState?.owner === merchantKeypair.publicKey();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; txHash?: string; error?: boolean } | null>(null);
  const [qrId, setQrId] = useState<string | null>(null);
  const [sweepOpen, setSweepOpen] = useState(false);
  const [sweepRecipient, setSweepRecipient] = useState(merchantKeypair.publicKey());
  const [sweepAmount, setSweepAmount] = useState("");

  const handleSettle = async (inv: InvoiceRecord) => {
    setNotice(null);
    setBusyAction(`settle-${inv.id}`);
    try {
      await onEnsureMerchantFunded();
      const amount = inv.amount > 0n ? inv.amount : splitterState?.balanceStroops ?? 0n;
      const { txHash } = await settleDepositFlowB(merchantKeypair, activeSplitterId, inv.id, amount);
      setNotice({ text: `Settled ${stroopsToXlm(amount)} XLM for #${inv.id}`, txHash });
      await Promise.all([onRefresh(), onRefreshEvents()]);
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async (inv: InvoiceRecord) => {
    setNotice(null);
    setBusyAction(`cancel-${inv.id}`);
    try {
      await onEnsureMerchantFunded();
      const { txHash } = await cancelInvoice(merchantKeypair, activeSplitterId, inv.id);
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
    if (!isValidPublicKey(sweepRecipient.trim())) {
      setNotice({ text: "Enter a valid G… recipient.", error: true });
      return;
    }
    let amt: bigint;
    try {
      amt = xlmToStroops(sweepAmount);
      if (amt <= 0n) throw new Error("Amount must be greater than 0.");
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "Invalid amount.", error: true });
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
      setNotice({ text: `Swept ${stroopsToXlm(amt)} XLM`, txHash });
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
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Invoices
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <AddressChip
              value={activeSplitterId}
              href={EXPLORER_CONTRACT_URL(activeSplitterId)}
            />
            {splitterState && (
              <>
                <AddressChip
                  value={splitterState.owner}
                  label={`Owner ${shortAddr(splitterState.owner, 4, 4)}`}
                  href={EXPLORER_ACCOUNT_URL(splitterState.owner)}
                />
                <Tooltip
                  align="left"
                  content="Unsettled Flow B deposits currently sitting in this contract."
                >
                  <span
                    tabIndex={0}
                    className="cursor-help rounded-lg bg-white/[0.045] px-2 py-1 font-mono text-xs text-zinc-200 tabular-nums"
                  >
                    {stroopsToXlm(splitterState.balanceStroops)} XLM held
                  </span>
                </Tooltip>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeSplitterId !== CONFIG.demoSplitterContractId && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onSelectSplitter(CONFIG.demoSplitterContractId)}
            >
              Demo splitter
            </Button>
          )}
          <Button size="sm" variant="secondary" loading={loadingState} onClick={onRefresh}>
            <ArrowsClockwise className="h-3.5 w-3.5" weight="bold" />
            Refresh
          </Button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs ring-1 ${
            notice.error
              ? "bg-rose-500/10 text-rose-200 ring-rose-500/20"
              : "bg-teal-500/10 text-teal-100 ring-teal-500/25"
          }`}
        >
          <span>{notice.text}</span>
          {notice.txHash && (
            <AddressChip value={notice.txHash} href={EXPLORER_TX_URL(notice.txHash)} />
          )}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl bg-surface ring-1 ring-white/[0.06]">
        {!splitterState || splitterState.invoices.length === 0 ? (
          <p className="p-8 text-center text-sm text-zinc-500">
            {loadingState ? "Loading invoices…" : "No invoices on this splitter yet."}
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {splitterState.invoices.map((inv) => {
              const canSettle =
                isOwner &&
                inv.status === "Open" &&
                splitterState.balanceStroops >= (inv.amount > 0n ? inv.amount : 1n);
              const showQr = qrId === String(inv.id);

              return (
                <li key={String(inv.id)} className="px-5 py-4 transition-colors hover:bg-white/[0.02]">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-xs text-zinc-500 tabular-nums">
                          #{String(inv.id)}
                        </span>
                        <span className="text-sm font-medium text-zinc-100">
                          {inv.memoLabel}
                        </span>
                        <StatusDot status={inv.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <AddressChip value={inv.muxedAddress} head={8} tail={6} />
                        <button
                          type="button"
                          onClick={() => setQrId(showQr ? null : String(inv.id))}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-white/[0.045] text-zinc-400 hover:bg-white/[0.1] hover:text-teal-300"
                          aria-label="Toggle QR"
                        >
                          <QrCode className="h-3.5 w-3.5" weight="duotone" />
                        </button>
                        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                          {inv.splits.map((s) => bpsToPercent(s.bps)).join(" / ")}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <span className="mr-1 font-mono text-sm font-semibold text-white tabular-nums">
                        {inv.amount > 0n
                          ? `${stroopsToXlm(inv.amount)} XLM`
                          : inv.totalPaid > 0n
                          ? `${stroopsToXlm(inv.totalPaid)} XLM`
                          : "Open"}
                      </span>
                      {canSettle && (
                        <Tooltip
                          align="right"
                          content="Split the held Flow B deposit out to this invoice's recipients."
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
                      <Button size="sm" variant="secondary" onClick={() => onOpenInvoice(inv.id)}>
                        Open
                        <ArrowRight className="h-3.5 w-3.5" weight="bold" />
                      </Button>
                    </div>
                  </div>

                  <AnimatePresence>
                    {showQr && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3 flex flex-col items-start gap-4 rounded-xl bg-black/30 p-3.5 sm:flex-row sm:items-center">
                          <div className="rounded-lg bg-white p-2">
                            <QRCodeSVG value={inv.muxedAddress} size={84} />
                          </div>
                          <p className="break-all font-mono text-[11px] text-zinc-400">
                            {inv.muxedAddress}
                          </p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-surface p-5 ring-1 ring-white/[0.06]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Tooltip
            align="left"
            content="Protocol 30 SAC transfer events tagging each incoming deposit with its invoice ID."
          >
            <div tabIndex={0} className="flex cursor-help items-center gap-2">
              <Broadcast className="h-4 w-4 text-teal-400" weight="duotone" />
              <h2 className="text-sm font-medium text-zinc-100">
                Live to_muxed_id deposits
              </h2>
            </div>
          </Tooltip>
          <div className="flex items-center gap-2">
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
              Scan RPC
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
              className="mb-4 flex flex-col gap-2 overflow-hidden sm:flex-row"
            >
              <input
                className={cn(INPUT_CLASSES, "min-w-0 flex-1 font-mono text-xs")}
                placeholder="G… recovery address"
                value={sweepRecipient}
                onChange={(e) => setSweepRecipient(e.target.value)}
              />
              <input
                className={cn(INPUT_CLASSES, "w-full font-mono text-xs tabular-nums sm:w-28")}
                placeholder="XLM"
                value={sweepAmount}
                onChange={(e) => setSweepAmount(e.target.value)}
              />
              <Button type="submit" variant="primary" loading={busyAction === "sweep"}>
                Sweep
              </Button>
            </motion.form>
          )}
        </AnimatePresence>

        {eventsError && (
          <p className="mb-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {eventsError}
          </p>
        )}

        {deposits.length === 0 ? (
          <p className="py-3 text-xs text-zinc-500">
            {loadingEvents
              ? "Scanning last 9,500 Testnet ledgers…"
              : "No recent muxed deposit events in this window."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <tbody className="divide-y divide-white/[0.05]">
                {deposits.map((ev) => (
                  <tr key={ev.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-teal-300 tabular-nums">
                      #{ev.muxedId}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-zinc-400">
                      {shortAddr(ev.from, 6, 5)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono font-medium text-white tabular-nums">
                      {stroopsToXlm(ev.amountStroops)} XLM
                    </td>
                    <td className="py-2.5 text-right">
                      <AddressChip
                        value={ev.txHash}
                        href={EXPLORER_TX_URL(ev.txHash)}
                        head={5}
                        tail={4}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
