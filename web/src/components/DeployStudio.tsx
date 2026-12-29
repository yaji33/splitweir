import { useState } from "react";
import { BookmarkSimple, Plus, RocketLaunch, Sparkle, Trash } from "@phosphor-icons/react";
import { ContractPrismIcon, SplitFlowIcon } from "./ui/Icons";
import {
  CONFIG,
  EXPLORER_TX_URL,
  bpsToPercent,
  getTokenInfo,
  parseTokenAmount,
  shortAddr,
} from "../lib/config";
import {
  type SplitterState,
  type WalletSigner,
  createInvoice,
  deployMerchantSplitter,
  isValidContractId,
  isValidStellarAddress,
} from "../lib/stellar";
import { validateSplitDrafts } from "../lib/validation";
import { cn } from "../lib/cn";
import { AddressChip, Button, INPUT_CLASSES } from "./ui/Primitives";
import { WeirDiagram } from "./WeirDiagram";

const STORAGE_PRESETS = "splitweir_presets_v1";

interface SplitPreset {
  id: string;
  name: string;
  builtin?: boolean;
  rows: { role: string; percent: string; recipient?: string }[];
}

const BUILTIN_PRESETS: SplitPreset[] = [
  {
    id: "builtin-agency",
    name: "Agency 70/20/10",
    builtin: true,
    rows: [
      { role: "Lead Studio", percent: "70" },
      { role: "Tax Reserve", percent: "20" },
      { role: "Collaborator", percent: "10" },
    ],
  },
  {
    id: "builtin-cofounders",
    name: "50/50 Co-Founders",
    builtin: true,
    rows: [
      { role: "Founder A", percent: "50" },
      { role: "Founder B", percent: "50" },
    ],
  },
  {
    id: "builtin-solo-tax",
    name: "Solo + 25% Tax",
    builtin: true,
    rows: [
      { role: "Operating", percent: "75" },
      { role: "Tax Vault", percent: "25" },
    ],
  },
];

function loadCustomPresets(): SplitPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_PRESETS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SplitPreset[]) : [];
  } catch {
    return [];
  }
}

interface DeployStudioProps {
  splitterState: SplitterState | null;
  activeSplitterId: string;
  merchantSigner: WalletSigner;
  defaultSecondaryAddress: string;
  signerMode: "wallet" | "demo";
  walletName: string;
  isWrongNetwork: boolean;
  isWalletUnfunded: boolean;
  onSelectSplitter: (id: string) => void;
  onInvoiceCreated: (invoiceId: bigint) => Promise<void>;
  onEnsureMerchantFunded: () => Promise<void>;
}

interface DraftSplit {
  role: string;
  recipient: string;
  percent: string;
}

type AssetChoice = "XLM" | "USDC" | "CUSTOM";
type ExpiryChoice = "0" | "86400" | "604800" | "2592000";

const EXPIRY_OPTIONS: { value: ExpiryChoice; label: string }[] = [
  { value: "0", label: "None" },
  { value: "86400", label: "24h" },
  { value: "604800", label: "7d" },
  { value: "2592000", label: "30d" },
];

export function DeployStudio({
  splitterState,
  activeSplitterId,
  merchantSigner,
  defaultSecondaryAddress,
  signerMode,
  walletName,
  isWrongNetwork,
  isWalletUnfunded,
  onSelectSplitter,
  onInvoiceCreated,
  onEnsureMerchantFunded,
}: DeployStudioProps) {
  const isOwner = splitterState?.owner === merchantSigner.publicKey;

  const [invoiceIdInput, setInvoiceIdInput] = useState(() =>
    String(Math.floor(4000 + Math.random() * 5000))
  );
  const [memoLabel, setMemoLabel] = useState("Studio Retainer");
  const [assetChoice, setAssetChoice] = useState<AssetChoice>("XLM");
  const [expiryChoice, setExpiryChoice] = useState<ExpiryChoice>("0");
  const [customTokenId, setCustomTokenId] = useState("");
  const [amountInput, setAmountInput] = useState("5");
  const [isOpenAmount, setIsOpenAmount] = useState(false);
  const [splits, setSplits] = useState<DraftSplit[]>([
    { role: "Studio", recipient: merchantSigner.publicKey, percent: "75" },
    { role: "Tax Vault", recipient: defaultSecondaryAddress, percent: "25" },
  ]);
  const [customPresets, setCustomPresets] = useState<SplitPreset[]>(loadCustomPresets);
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [presetName, setPresetName] = useState("");

  const [busy, setBusy] = useState<"deploy" | "create" | null>(null);
  const [busyText, setBusyText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);

  const applyPreset = (preset: SplitPreset) => {
    setSplits(
      preset.rows.map((row, idx) => {
        const fallback =
          idx === 0
            ? merchantSigner.publicKey
            : idx === 1
            ? defaultSecondaryAddress
            : "";
        return {
          role: row.role,
          percent: row.percent,
          recipient: row.recipient || splits[idx]?.recipient || fallback,
        };
      })
    );
  };

  const handleSavePreset = () => {
    const name = presetName.trim();
    if (!name) return;
    const next: SplitPreset = {
      id: `custom-${Date.now()}`,
      name,
      rows: splits.map((s) => ({
        role: s.role.trim(),
        percent: s.percent.trim(),
        recipient: s.recipient.trim(),
      })),
    };
    const updated = [...customPresets, next];
    setCustomPresets(updated);
    try {
      localStorage.setItem(STORAGE_PRESETS, JSON.stringify(updated));
    } catch {
    }
    setPresetName("");
    setSavePresetOpen(false);
  };

  const handleDeletePreset = (id: string) => {
    const updated = customPresets.filter((p) => p.id !== id);
    setCustomPresets(updated);
    try {
      localStorage.setItem(STORAGE_PRESETS, JSON.stringify(updated));
    } catch {
    }
  };

  const selectedTokenId =
    assetChoice === "XLM"
      ? CONFIG.nativeXlmSacId
      : assetChoice === "USDC"
      ? CONFIG.testnetUsdcSacId
      : customTokenId.trim();

  const tokenSymbol =
    assetChoice === "CUSTOM" ? getTokenInfo(selectedTokenId).symbol : assetChoice;

  const parsedBps = splits.map((s) => {
    const n = Number(s.percent);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  });
  const totalBps = parsedBps.reduce((a, b) => a + b, 0);

  const splitEvenly = () => {
    const count = splits.length;
    if (count === 0) return;
    const base = Math.floor(10_000 / count);
    const rem = 10_000 - base * count;
    setSplits(
      splits.map((s, idx) => ({
        ...s,
        percent: String((base + (idx === 0 ? rem : 0)) / 100),
      }))
    );
  };

  let previewStroops = 100_000_000n;
  if (!isOpenAmount) {
    try {
      previewStroops = parseTokenAmount(amountInput);
    } catch {
      previewStroops = 0n;
    }
  }

  const handleDeploy = async () => {
    setErrorMsg(null);
    setLastTx(null);
    if (signerMode === "wallet" && isWrongNetwork) {
      setErrorMsg(`Switch ${walletName} to Stellar Testnet before signing.`);
      return;
    }
    if (signerMode === "wallet" && isWalletUnfunded) {
      setErrorMsg(`Your ${walletName} Testnet wallet is unfunded. Open it in the bottom-left dock and click Fund Testnet XLM.`);
      return;
    }
    setBusy("deploy");
    try {
      if (signerMode === "demo") {
        setBusyText("Funding demo merchant…");
        await onEnsureMerchantFunded();
        setBusyText("Deploying contract…");
      } else {
        setBusyText(`Confirm in ${walletName}…`);
      }
      const { contractId, txHash } = await deployMerchantSplitter(merchantSigner);
      setSplits([
        { role: "Studio", recipient: merchantSigner.publicKey, percent: "75" },
        { role: "Tax Vault", recipient: defaultSecondaryAddress, percent: "25" },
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

    if (signerMode === "wallet" && isWrongNetwork) {
      setErrorMsg(`Switch ${walletName} to Stellar Testnet before signing.`);
      return;
    }
    if (signerMode === "wallet" && isWalletUnfunded) {
      setErrorMsg(`Your ${walletName} Testnet wallet is unfunded. Open it in the bottom-left dock and click Fund Testnet XLM.`);
      return;
    }
    if (!/^\d+$/.test(invoiceIdInput.trim())) {
      setErrorMsg("Invoice ID must be a whole number.");
      return;
    }
    if (!isValidContractId(selectedTokenId)) {
      setErrorMsg("Enter a valid C… token contract ID.");
      return;
    }
    const splitError = validateSplitDrafts(
      splits.map((s, idx) => ({
        recipient: s.recipient,
        bps: parsedBps[idx],
        role: s.role,
      })),
      activeSplitterId,
      isValidStellarAddress
    );
    if (splitError) {
      setErrorMsg(splitError);
      return;
    }

    let amountStroops = 0n;
    if (!isOpenAmount) {
      try {
        amountStroops = parseTokenAmount(amountInput);
        if (amountStroops <= 0n) throw new Error("Amount must be greater than 0.");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Invalid amount.");
        return;
      }
    }

    setBusy("create");
    try {
      if (signerMode === "demo") {
        setBusyText("Publishing invoice…");
        await onEnsureMerchantFunded();
      } else {
        setBusyText(`Confirm in ${walletName}…`);
      }
      const id = BigInt(invoiceIdInput.trim());
      const expirySeconds = Number(expiryChoice);
      const expiresAt =
        expirySeconds > 0 ? Math.floor(Date.now() / 1000) + expirySeconds : 0;
      const { txHash } = await createInvoice(merchantSigner, activeSplitterId, {
        invoiceId: id,
        token: selectedTokenId,
        amountStroops,
        splits: splits.map((s, idx) => ({
          recipient: s.recipient.trim(),
          bps: parsedBps[idx],
          role: s.role.trim(),
        })),
        memoLabel,
        expiresAt,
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
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Create Split
            </h1>
            <p className="text-xs text-zinc-500">
              Launch an isolated merchant contract before issuing invoice links.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium">
            <span className="rounded-full bg-teal-500/16 px-2.5 py-1 text-teal-200">
              1 · Deploy splitter
            </span>
            <span className="rounded-full bg-white/[0.045] px-2.5 py-1 text-zinc-400">
              2 · Create invoice
            </span>
          </div>
        </div>

        <section className="surface-stage space-y-6 rounded-3xl p-6 sm:p-8">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-500/14 text-teal-300 shadow-[inset_0_1px_0_rgba(94,234,212,0.2)]">
              <SplitFlowIcon className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-white">
                Deploy your own splitter
              </h2>
              <p className="text-sm text-zinc-400">
                Each merchant owns an isolated Soroban contract with zero admin keys. Deploy once, then issue unlimited memo-free W… invoice links.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="surface-tile rounded-2xl p-3.5 text-left">
              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                Owner
              </div>
              <div className="mt-1 text-xs font-medium text-zinc-100">
                {signerMode === "wallet" ? walletName : "Demo Merchant"}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-teal-300">
                {shortAddr(merchantSigner.publicKey, 5, 4)}
              </div>
            </div>
            <div className="surface-tile rounded-2xl p-3.5 text-left">
              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                Instant splits
              </div>
              <div className="mt-1 text-xs leading-relaxed text-zinc-300">
                1 to 10 recipients per invoice · G… wallets or nested C… contracts.
              </div>
            </div>
            <div className="surface-tile rounded-2xl p-3.5 text-left">
              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                Non-custodial
              </div>
              <div className="mt-1 text-xs leading-relaxed text-zinc-300">
                Zero balance held after Flow A · permissionless Flow B settle.
              </div>
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="rounded-xl bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              size="lg"
              loading={busy === "deploy"}
              onClick={handleDeploy}
              className="w-full sm:w-auto sm:px-8"
            >
              <RocketLaunch className="h-4 w-4" weight="duotone" />
              {busy === "deploy" ? busyText : "Deploy on Testnet"}
            </Button>
            <span className="text-xs text-zinc-500">
              Free on Stellar Testnet · ~5 seconds
            </span>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Create invoice
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <AddressChip value={activeSplitterId} />
            {lastTx && <AddressChip value={lastTx} href={EXPLORER_TX_URL(lastTx)} />}
          </div>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            setSplits([
              { role: "Studio", recipient: merchantSigner.publicKey, percent: "75" },
              { role: "Tax Vault", recipient: defaultSecondaryAddress, percent: "25" },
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
          className="rounded-xl bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      <WeirDiagram
        invoiceId={/^\d+$/.test(invoiceIdInput.trim()) ? invoiceIdInput.trim() : undefined}
        amountStroops={previewStroops}
        tokenSymbol={tokenSymbol}
        isOpenAmount={false}
        splits={splits.map((s, idx) => ({
          recipient: s.recipient,
          bps: parsedBps[idx],
        }))}
        recipientRoles={splits.map((s) => s.role)}
        showQrToggle={false}
      />

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="surface-stage space-y-4 rounded-2xl p-5 sm:p-6 lg:col-span-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-zinc-400">Asset</label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/25 p-1">
              {(["XLM", "USDC", "CUSTOM"] as AssetChoice[]).map((choice) => {
                const active = assetChoice === choice;
                return (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => setAssetChoice(choice)}
                    className={cn(
                      "cursor-pointer rounded-lg py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-white/[0.12] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    )}
                  >
                    {choice === "CUSTOM" ? "Custom" : choice}
                  </button>
                );
              })}
            </div>
            {assetChoice === "USDC" && (
              <p className="text-[11px] text-zinc-500">
                Sender and recipients need a Testnet USDC trustline.
              </p>
            )}
            {assetChoice === "CUSTOM" && (
              <input
                className={cn(INPUT_CLASSES, "font-mono text-xs")}
                placeholder="C… SAC token contract ID"
                value={customTokenId}
                onChange={(e) => setCustomTokenId(e.target.value)}
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_112px]">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                Label
              </label>
              <input
                className={INPUT_CLASSES}
                value={memoLabel}
                onChange={(e) => setMemoLabel(e.target.value)}
                placeholder="Design sprint"
                maxLength={64}
              />
            </div>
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
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
              <label>Amount ({tokenSymbol})</label>
              <div className="flex items-center gap-0.5 rounded-lg bg-black/25 p-0.5">
                {([false, true] as const).map((openVal) => {
                  const active = isOpenAmount === openVal;
                  return (
                    <button
                      key={String(openVal)}
                      type="button"
                      onClick={() => setIsOpenAmount(openVal)}
                      className={cn(
                        "cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                        active
                          ? "bg-white/[0.12] text-white"
                          : "text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      {openVal ? "Open" : "Fixed"}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              className={`${INPUT_CLASSES} font-mono tabular-nums`}
              value={isOpenAmount ? "10 (preview)" : amountInput}
              disabled={isOpenAmount}
              onChange={(e) => setAmountInput(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-zinc-400">Expiry</label>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/25 p-1">
              {EXPIRY_OPTIONS.map((opt) => {
                const active = expiryChoice === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setExpiryChoice(opt.value)}
                    className={cn(
                      "cursor-pointer rounded-lg py-1.5 text-xs font-medium transition-colors",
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
          </div>
        </div>

        <div className="surface-stage flex flex-col justify-between space-y-4 rounded-2xl p-5 sm:p-6 lg:col-span-7">
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1 font-medium text-zinc-400">
                  <BookmarkSimple className="h-3 w-3 text-teal-400" weight="duotone" />
                  Presets
                </span>
                <button
                  type="button"
                  onClick={() => setSavePresetOpen((v) => !v)}
                  className="cursor-pointer font-medium text-teal-300 transition-colors hover:text-teal-200"
                >
                  {savePresetOpen ? "Cancel" : "Save preset"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[...BUILTIN_PRESETS, ...customPresets].map((preset) => (
                  <span
                    key={preset.id}
                    className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] text-zinc-300"
                  >
                    <button
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="cursor-pointer transition-colors hover:text-teal-300"
                    >
                      {preset.name}
                    </button>
                    {!preset.builtin && (
                      <button
                        type="button"
                        aria-label={`Delete preset ${preset.name}`}
                        onClick={() => handleDeletePreset(preset.id)}
                        className="ml-0.5 cursor-pointer text-zinc-500 hover:text-rose-300"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {savePresetOpen && (
                <div className="flex items-center gap-2">
                  <input
                    className={cn(INPUT_CLASSES, "h-8 flex-1 text-xs")}
                    placeholder="Preset name (e.g. Podcast Split)"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleSavePreset}
                    disabled={!presetName.trim()}
                  >
                    Save
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-zinc-400">Recipients</span>
                <div className="flex items-center gap-2">
                  {splits.length > 1 && (
                    <button
                      type="button"
                      onClick={splitEvenly}
                      className="cursor-pointer text-[11px] font-medium text-zinc-400 transition-colors hover:text-teal-300"
                    >
                      Split evenly
                    </button>
                  )}
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums",
                      totalBps === 10_000
                        ? "bg-teal-500/14 text-teal-300"
                        : "bg-rose-500/14 text-rose-300"
                    )}
                  >
                    {bpsToPercent(totalBps)}
                  </span>
                </div>
              </div>

              {splits.map((s, idx) => (
                <div key={idx} className="surface-tile space-y-2 rounded-xl p-3">
                  <div className="flex items-center gap-2">
                    <input
                      className={cn(INPUT_CLASSES, "h-8 min-w-0 flex-1 text-xs")}
                      placeholder="Role (e.g. Studio)"
                      maxLength={32}
                      value={s.role}
                      onChange={(e) => {
                        const next = [...splits];
                        next[idx] = { ...next[idx], role: e.target.value };
                        setSplits(next);
                      }}
                    />
                    <input
                      className={cn(INPUT_CLASSES, "h-8 w-20 shrink-0 text-right font-mono text-xs tabular-nums")}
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
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-rose-500/12 hover:text-rose-300"
                      >
                        <Trash className="h-3.5 w-3.5" weight="duotone" />
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      className={cn(INPUT_CLASSES, "h-8 w-full font-mono text-[11px]")}
                      placeholder="G… wallet or C… contract/vault"
                      value={s.recipient}
                      onChange={(e) => {
                        const next = [...splits];
                        next[idx] = { ...next[idx], recipient: e.target.value };
                        setSplits(next);
                      }}
                    />
                    {s.recipient.trim().startsWith("C") && (
                      <span className="pointer-events-none absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-0.5 rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-medium text-sky-300">
                        <ContractPrismIcon className="h-2.5 w-2.5" />
                        C…
                      </span>
                    )}
                  </div>
                </div>
              ))}

              {splits.length < 10 && (
                <button
                  type="button"
                  onClick={() => {
                    const remaining = Math.max(0, Math.round((10_000 - totalBps) / 100));
                    setSplits([
                      ...splits,
                      { role: "", recipient: "", percent: String(remaining) },
                    ]);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-teal-300"
                >
                  <Plus className="h-3.5 w-3.5" weight="bold" />
                  Add channel
                </button>
              )}
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={busy === "create"}
            disabled={busy !== null}
            className="w-full"
          >
            {busy === "create" ? busyText : "Publish on Testnet"}
          </Button>
        </div>
      </form>
    </div>
  );
}
