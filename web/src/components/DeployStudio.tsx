import { useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { GitFork, Plus, RocketLaunch, Sparkle, Trash } from "@phosphor-icons/react";
import {
  CONFIG,
  EXPLORER_TX_URL,
  bpsToPercent,
  xlmToStroops,
} from "../lib/config";
import {
  type SplitterState,
  createInvoice,
  deployMerchantSplitter,
  isValidPublicKey,
} from "../lib/stellar";
import { cn } from "../lib/cn";
import { AddressChip, Button, INPUT_CLASSES } from "./ui/Primitives";
import { WeirDiagram } from "./WeirDiagram";

interface DeployStudioProps {
  splitterState: SplitterState | null;
  activeSplitterId: string;
  merchantKeypair: Keypair;
  payerPublicKey: string;
  onSelectSplitter: (id: string) => void;
  onInvoiceCreated: (invoiceId: bigint) => Promise<void>;
  onEnsureMerchantFunded: () => Promise<void>;
}

interface DraftSplit {
  recipient: string;
  percent: string;
}

export function DeployStudio({
  splitterState,
  activeSplitterId,
  merchantKeypair,
  payerPublicKey,
  onSelectSplitter,
  onInvoiceCreated,
  onEnsureMerchantFunded,
}: DeployStudioProps) {
  const isOwner = splitterState?.owner === merchantKeypair.publicKey();

  const [invoiceIdInput, setInvoiceIdInput] = useState(() =>
    String(Math.floor(4000 + Math.random() * 5000))
  );
  const [memoLabel, setMemoLabel] = useState("Studio Retainer");
  const [amountInput, setAmountInput] = useState("5");
  const [isOpenAmount, setIsOpenAmount] = useState(false);
  const [splits, setSplits] = useState<DraftSplit[]>([
    { recipient: merchantKeypair.publicKey(), percent: "75" },
    { recipient: payerPublicKey, percent: "25" },
  ]);

  const [busy, setBusy] = useState<"deploy" | "create" | null>(null);
  const [busyText, setBusyText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);

  const parsedBps = splits.map((s) => {
    const n = Number(s.percent);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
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

  const handleDeploy = async () => {
    setErrorMsg(null);
    setLastTx(null);
    setBusy("deploy");
    try {
      setBusyText("Funding merchant…");
      await onEnsureMerchantFunded();
      setBusyText("Deploying contract…");
      const { contractId, txHash } = await deployMerchantSplitter(merchantKeypair);
      setSplits([
        { recipient: merchantKeypair.publicKey(), percent: "75" },
        { recipient: payerPublicKey, percent: "25" },
      ]);
      setLastTx(txHash);
      onSelectSplitter(contractId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      setBusyText("");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLastTx(null);

    if (!/^\d+$/.test(invoiceIdInput.trim())) {
      setErrorMsg("Invoice ID must be a whole number.");
      return;
    }
    if (totalBps !== 10_000) {
      setErrorMsg(`Splits must total 100% (currently ${bpsToPercent(totalBps)}).`);
      return;
    }
    for (const s of splits) {
      if (!isValidPublicKey(s.recipient.trim())) {
        setErrorMsg("Every recipient must be a valid G… Stellar address.");
        return;
      }
    }

    let amountStroops = 0n;
    if (!isOpenAmount) {
      try {
        amountStroops = xlmToStroops(amountInput);
        if (amountStroops <= 0n) throw new Error("Amount must be greater than 0.");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Invalid amount.");
        return;
      }
    }

    setBusy("create");
    try {
      setBusyText("Publishing invoice…");
      await onEnsureMerchantFunded();
      const id = BigInt(invoiceIdInput.trim());
      const { txHash } = await createInvoice(merchantKeypair, activeSplitterId, {
        invoiceId: id,
        token: CONFIG.nativeXlmSacId,
        amountStroops,
        splits: splits.map((s, idx) => ({
          recipient: s.recipient.trim(),
          bps: parsedBps[idx],
        })),
        memoLabel,
      });
      setLastTx(txHash);
      setInvoiceIdInput(String(Number(id) + 1));
      await onInvoiceCreated(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      setBusyText("");
    }
  };

  if (!isOwner) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center rounded-3xl bg-surface px-8 py-14 text-center ring-1 ring-white/[0.06]">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-400 ring-1 ring-teal-500/20">
          <GitFork className="h-7 w-7" weight="duotone" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Launch your own splitter
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Non-custodial contract. Zero admin keys.
        </p>

        {errorMsg && (
          <p className="mt-5 w-full rounded-xl bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 ring-1 ring-rose-500/20">
            {errorMsg}
          </p>
        )}

        <Button
          variant="primary"
          size="lg"
          loading={busy === "deploy"}
          onClick={handleDeploy}
          className="mt-7 w-full sm:w-auto sm:px-8"
        >
          <RocketLaunch className="h-4 w-4" weight="duotone" />
          {busy === "deploy" ? busyText : "Deploy on Testnet"}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Create invoice
          </h1>
          <div className="flex items-center gap-2">
            <AddressChip value={activeSplitterId} />
            {lastTx && <AddressChip value={lastTx} href={EXPLORER_TX_URL(lastTx)} />}
          </div>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            setSplits([
              { recipient: merchantKeypair.publicKey(), percent: "75" },
              { recipient: payerPublicKey, percent: "25" },
            ])
          }
        >
          <Sparkle className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
          Fill demo split
        </Button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/10 px-4 py-3 text-xs text-rose-200 ring-1 ring-rose-500/20"
        >
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl bg-surface p-6 ring-1 ring-white/[0.06] lg:col-span-5"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                Invoice ID
              </label>
              <input
                className={`${INPUT_CLASSES} font-mono tabular-nums`}
                value={invoiceIdInput}
                onChange={(e) => setInvoiceIdInput(e.target.value)}
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-400">
                <label>Amount (XLM)</label>
                <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-normal text-zinc-500">
                  <input
                    type="checkbox"
                    checked={isOpenAmount}
                    onChange={(e) => setIsOpenAmount(e.target.checked)}
                    className="accent-teal-500"
                  />
                  Open
                </label>
              </div>
              <input
                className={`${INPUT_CLASSES} font-mono tabular-nums`}
                value={isOpenAmount ? "0" : amountInput}
                disabled={isOpenAmount}
                onChange={(e) => setAmountInput(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-400">
              Label
            </label>
            <input
              className={INPUT_CLASSES}
              value={memoLabel}
              onChange={(e) => setMemoLabel(e.target.value)}
              placeholder="Design sprint"
            />
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-400">Recipients</span>
              <span
                className={`font-mono tabular-nums ${
                  totalBps === 10_000 ? "text-teal-400" : "text-rose-400"
                }`}
              >
                {bpsToPercent(totalBps)}
              </span>
            </div>

            {splits.map((s, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  className={cn(INPUT_CLASSES, "min-w-0 flex-1 font-mono text-xs")}
                  placeholder="G… address"
                  value={s.recipient}
                  onChange={(e) => {
                    const next = [...splits];
                    next[idx] = { ...next[idx], recipient: e.target.value };
                    setSplits(next);
                  }}
                />
                <input
                  className={cn(INPUT_CLASSES, "w-20 shrink-0 text-right font-mono text-xs tabular-nums")}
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
                    aria-label="Remove recipient"
                    onClick={() => setSplits(splits.filter((_, i) => i !== idx))}
                    className="inline-flex h-10 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash className="h-4 w-4" weight="duotone" />
                  </button>
                )}
              </div>
            ))}

            {splits.length < 10 && (
              <button
                type="button"
                onClick={() => setSplits([...splits, { recipient: "", percent: "0" }])}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-teal-300"
              >
                <Plus className="h-3.5 w-3.5" weight="bold" />
                Add channel
              </button>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={busy === "create"}
            className="w-full"
          >
            {busy === "create" ? busyText : "Publish on Testnet"}
          </Button>
        </form>

        <div className="flex flex-col justify-center lg:col-span-7">
          <WeirDiagram
            amountStroops={previewStroops}
            isOpenAmount={isOpenAmount}
            splits={splits.map((s, idx) => ({
              recipient: s.recipient,
              bps: parsedBps[idx],
            }))}
            showQrToggle={false}
          />
        </div>
      </div>
    </div>
  );
}
