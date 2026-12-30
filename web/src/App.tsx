import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  Key,
  PlusCircle,
  SquaresFour,
  Wallet,
  Warning,
} from "@phosphor-icons/react";
import {
  CONFIG,
  EXPLORER_CONTRACT_URL,
  shortAddr,
} from "./lib/config";
import { formatError } from "./lib/errors";
import {
  type MuxedDepositEvent,
  type SplitterState,
  fetchAccountXlmBalance,
  fetchDepositActivity,
  fetchSplitterState,
  fundWithFriendbot,
  isValidContractId,
  keypairSigner,
} from "./lib/stellar";
import type { PendingDeposits } from "./lib/reconcile";
import {
  type ConnectedWallet,
  createWalletSigner,
  disconnectWallet,
  restoreSavedWallet,
} from "./lib/wallet";
import { LiveSplitView } from "./components/LiveSplitView";
import { WalletModal } from "./components/WalletModal";
import { SplitFlowIcon, WeirMark } from "./components/ui/Icons";
import { AddressChip, Button } from "./components/ui/Primitives";
import { CreateSkeleton, DashboardSkeleton } from "./components/ui/Skeletons";

const RETIRED_DEMO_SPLITTERS = new Set([
  "CBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZE6LQ",
  "CA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQPFE",
]);

const InvoicesView = lazy(() =>
  import("./components/InvoicesView").then((m) => ({ default: m.InvoicesView }))
);
const DeployStudio = lazy(() =>
  import("./components/DeployStudio").then((m) => ({ default: m.DeployStudio }))
);

const STORAGE_MERCHANT = "splitweir_demo_merchant_seed";
const STORAGE_PAYER = "splitweir_demo_payer_seed";

type ViewTab = "live" | "invoices" | "deploy";

const TABS: { id: ViewTab; label: string; shortLabel: string }[] = [
  { id: "live", label: "Checkout", shortLabel: "Pay" },
  { id: "invoices", label: "Dashboard", shortLabel: "Dash" },
  { id: "deploy", label: "Create Split", shortLabel: "Create" },
];

function getOrCreateKeypair(storageKey: string): Keypair {
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) return Keypair.fromSecret(saved);
  } catch {
  }
  const kp = Keypair.random();
  try {
    sessionStorage.setItem(storageKey, kp.secret());
  } catch {
  }
  return kp;
}

export default function App() {
  const initialParams = new URLSearchParams(window.location.search);
  const rawSplitterParam = initialParams.get("splitter");
  const initialSplitter =
    rawSplitterParam &&
    !RETIRED_DEMO_SPLITTERS.has(rawSplitterParam) &&
    isValidContractId(rawSplitterParam)
      ? rawSplitterParam
      : CONFIG.demoSplitterContractId;
  const initialInvoiceParam = initialParams.get("invoice");
  const initialClientMode = initialParams.get("mode") === "pay";

  const [tab, setTab] = useState<ViewTab>("live");
  const [clientMode, setClientMode] = useState(initialClientMode);
  const [activeSplitterId, setActiveSplitterId] = useState(initialSplitter);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<bigint | null>(() => {
    if (initialInvoiceParam && /^\d+$/.test(initialInvoiceParam)) {
      return BigInt(initialInvoiceParam);
    }
    return CONFIG.defaultOpenInvoiceId;
  });

  const [merchantKp, setMerchantKp] = useState<Keypair>(() =>
    getOrCreateKeypair(STORAGE_MERCHANT)
  );
  const [payerKp, setPayerKp] = useState<Keypair>(() =>
    getOrCreateKeypair(STORAGE_PAYER)
  );
  const [merchantBalance, setMerchantBalance] = useState<string>("—");
  const [payerBalance, setPayerBalance] = useState<string>("—");

  const [connectedWallet, setConnectedWallet] = useState<ConnectedWallet | null>(() =>
    restoreSavedWallet()
  );
  const [walletBalance, setWalletBalance] = useState<string>("—");
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletMode, setWalletMode] = useState<"wallet" | "demo">(() =>
    connectedWallet ? "wallet" : "demo"
  );

  const [keysOpen, setKeysOpen] = useState(false);
  const [fundingKeys, setFundingKeys] = useState(false);
  const [fundingWallet, setFundingWallet] = useState(false);
  const [walletFundError, setWalletFundError] = useState<string | null>(null);
  const sidebarWalletRef = useRef<HTMLDivElement>(null);
  const headerWalletRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!keysOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inSidebar = sidebarWalletRef.current?.contains(target) ?? false;
      const inHeader = headerWalletRef.current?.contains(target) ?? false;
      if (!inSidebar && !inHeader) setKeysOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setKeysOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [keysOpen]);

  const [splitterState, setSplitterState] = useState<SplitterState | null>(null);
  const [deposits, setDeposits] = useState<MuxedDepositEvent[]>([]);
  const [pendingBySplitter, setPendingBySplitter] = useState<{
    splitterId: string;
    amounts: PendingDeposits;
  } | null>(null);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const activeMode: "wallet" | "demo" =
    walletMode === "wallet" && connectedWallet ? "wallet" : "demo";

  const merchantSigner = useMemo(
    () =>
      activeMode === "wallet" && connectedWallet
        ? createWalletSigner(connectedWallet.address, connectedWallet.walletId)
        : keypairSigner(merchantKp),
    [activeMode, connectedWallet, merchantKp]
  );

  const payerSigner = useMemo(
    () =>
      activeMode === "wallet" && connectedWallet
        ? createWalletSigner(connectedWallet.address, connectedWallet.walletId)
        : keypairSigner(payerKp),
    [activeMode, connectedWallet, payerKp]
  );

  const isWrongNetwork =
    activeMode === "wallet" &&
    connectedWallet?.network !== null &&
    connectedWallet?.network !== undefined &&
    connectedWallet.network.toUpperCase() !== "TESTNET";

  const isWalletUnfunded = activeMode === "wallet" && walletBalance === "Unfunded";

  const isOwner =
    splitterState?.contractId === activeSplitterId &&
    splitterState.owner === merchantSigner.publicKey;

  const pendingDeposits =
    pendingBySplitter?.splitterId === activeSplitterId ? pendingBySplitter.amounts : {};

  const syncUrl = useCallback(
    (splitterId: string, invoiceId: bigint | null, view: ViewTab, payMode: boolean) => {
      const url = new URL(window.location.href);
      url.searchParams.set("splitter", splitterId);
      if (view === "live" && invoiceId !== null) {
        url.searchParams.set("invoice", String(invoiceId));
      } else {
        url.searchParams.delete("invoice");
      }
      if (payMode) {
        url.searchParams.set("mode", "pay");
      } else {
        url.searchParams.delete("mode");
      }
      window.history.replaceState({}, "", url.toString());
    },
    []
  );

  useEffect(() => {
    if (rawSplitterParam && RETIRED_DEMO_SPLITTERS.has(rawSplitterParam)) {
      syncUrl(CONFIG.demoSplitterContractId, selectedInvoiceId, tab, clientMode);
    }
  }, [rawSplitterParam, selectedInvoiceId, tab, clientMode, syncUrl]);

  const refreshBalances = useCallback(async () => {
    const [m, p, w] = await Promise.all([
      fetchAccountXlmBalance(merchantKp.publicKey()),
      fetchAccountXlmBalance(payerKp.publicKey()),
      connectedWallet ? fetchAccountXlmBalance(connectedWallet.address) : Promise.resolve("—"),
    ]);
    setMerchantBalance(m);
    setPayerBalance(p);
    setWalletBalance(w);
  }, [merchantKp, payerKp, connectedWallet]);

  const refreshState = useCallback(async () => {
    setLoadingState(true);
    try {
      const next = await fetchSplitterState(activeSplitterId);
      setSplitterState(next);
      setSelectedInvoiceId((prev) => {
        if (prev !== null && next.invoices.some((i) => i.id === prev)) {
          return prev;
        }
        const firstOpen = next.invoices.find((i) => i.status === "Open");
        return firstOpen?.id ?? next.invoices[0]?.id ?? null;
      });
    } catch {
      setSplitterState(null);
    } finally {
      setLoadingState(false);
    }
  }, [activeSplitterId]);

  const refreshEvents = useCallback(async () => {
    setLoadingEvents(true);
    setEventsError(null);
    try {
      const tokenIds = [CONFIG.nativeXlmSacId, CONFIG.testnetUsdcSacId];
      const activity = await fetchDepositActivity(activeSplitterId, tokenIds);
      setDeposits(activity.deposits);
      setPendingBySplitter({ splitterId: activeSplitterId, amounts: activity.pending });
    } catch (err) {
      setDeposits([]);
      setPendingBySplitter(null);
      setEventsError(formatError(err));
    } finally {
      setLoadingEvents(false);
    }
  }, [activeSplitterId]);

  useEffect(() => {
    void refreshState();
    void refreshEvents();
  }, [refreshState, refreshEvents]);

  useEffect(() => {
    void refreshBalances();
  }, [refreshBalances]);

  const handleWalletConnected = (wallet: ConnectedWallet) => {
    setConnectedWallet(wallet);
    setWalletMode("wallet");
    setWalletFundError(null);
    setKeysOpen(false);
    void fetchAccountXlmBalance(wallet.address).then(setWalletBalance);
  };

  const handleDisconnectWallet = () => {
    void disconnectWallet();
    setConnectedWallet(null);
    setWalletBalance("—");
    setWalletFundError(null);
    setWalletMode("demo");
    setKeysOpen(false);
  };

  const handleFundConnectedWallet = async () => {
    if (!connectedWallet) return;
    setWalletFundError(null);
    setFundingWallet(true);
    try {
      await fundWithFriendbot(connectedWallet.address);
      await refreshBalances();
    } catch (err) {
      setWalletFundError(formatError(err));
    } finally {
      setFundingWallet(false);
    }
  };

  const ensureMerchantFunded = useCallback(async () => {
    if (activeMode === "wallet") return;
    const bal = await fetchAccountXlmBalance(merchantKp.publicKey());
    if (bal === "Unfunded" || bal === "0") {
      await fundWithFriendbot(merchantKp.publicKey());
      await refreshBalances();
    }
  }, [activeMode, merchantKp, refreshBalances]);

  const ensurePayerFunded = useCallback(async (onFunding?: () => void) => {
    if (activeMode === "wallet") return;
    const bal = await fetchAccountXlmBalance(payerKp.publicKey());
    if (bal === "Unfunded" || bal === "0") {
      onFunding?.();
      await fundWithFriendbot(payerKp.publicKey());
      await refreshBalances();
    }
  }, [activeMode, payerKp, refreshBalances]);

  const handleFundBoth = async () => {
    setFundingKeys(true);
    try {
      await Promise.all([
        fundWithFriendbot(merchantKp.publicKey()),
        fundWithFriendbot(payerKp.publicKey()),
      ]);
      await refreshBalances();
    } finally {
      setFundingKeys(false);
    }
  };

  const handleResetKeys = () => {
    const nextM = Keypair.random();
    const nextP = Keypair.random();
    sessionStorage.setItem(STORAGE_MERCHANT, nextM.secret());
    sessionStorage.setItem(STORAGE_PAYER, nextP.secret());
    setMerchantKp(nextM);
    setPayerKp(nextP);
    setMerchantBalance("Unfunded");
    setPayerBalance("Unfunded");
  };

  const activeInvoice =
    splitterState?.invoices.find((i) => i.id === selectedInvoiceId) ?? null;

  const renderWalletPopover = (placement: "sidebar" | "header") => (
    <AnimatePresence>
      {keysOpen && (
        <motion.div
          initial={{ opacity: 0, y: placement === "sidebar" ? 8 : 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.98 }}
          transition={{ duration: 0.14 }}
          className={
            placement === "sidebar"
              ? "absolute bottom-full left-0 z-50 mb-2 w-64 rounded-2xl bg-[#161b26] p-4 shadow-[0_28px_70px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.09)]"
              : "absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl bg-[#161b26] p-4 shadow-[0_28px_70px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.09)]"
          }
        >
          {activeMode === "wallet" && connectedWallet ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-zinc-100">{connectedWallet.walletName}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    isWrongNetwork
                      ? "bg-amber-500/18 text-amber-200"
                      : "bg-teal-500/18 text-teal-200"
                  }`}
                >
                  {connectedWallet.network || "TESTNET"}
                </span>
              </div>
              {isWrongNetwork && (
                <div className="flex items-center gap-2 rounded-xl bg-amber-500/14 px-2.5 py-2 text-[11px] text-amber-200">
                  <Warning className="h-3.5 w-3.5 shrink-0" weight="duotone" />
                  Switch {connectedWallet.walletName} to Testnet.
                </div>
              )}
              <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                <AddressChip
                  value={connectedWallet.address}
                  head={6}
                  tail={4}
                  className="px-2 py-0.5 text-[11px]"
                />
                <span className="text-zinc-100 tabular-nums">
                  {walletBalance === "Unfunded" || walletBalance === "Unavailable"
                    ? walletBalance
                    : `${walletBalance} XLM`}
                </span>
              </div>
              {walletFundError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/12 px-2.5 py-1.5 text-[11px] text-rose-200"
                >
                  {walletFundError}
                </div>
              )}
              {walletBalance === "Unfunded" && !isWrongNetwork && (
                <Button
                  size="sm"
                  variant="primary"
                  className="w-full"
                  loading={fundingWallet}
                  onClick={() => void handleFundConnectedWallet()}
                >
                  Fund Testnet XLM
                </Button>
              )}
              <div className="flex items-center gap-2 pt-1">
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => {
                    setWalletMode("demo");
                    setKeysOpen(false);
                  }}
                >
                  Demo Mode
                </Button>
                <Button size="sm" variant="ghost" onClick={handleDisconnectWallet}>
                  Sign out
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between gap-2 text-xs font-medium text-zinc-100">
                <span className="inline-flex items-center gap-2">
                  <Key className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                  Demo Keys
                </span>
                {connectedWallet ? (
                  <button
                    type="button"
                    onClick={() => {
                      setWalletMode("wallet");
                      setKeysOpen(false);
                    }}
                    className="cursor-pointer text-[11px] font-medium text-teal-300 hover:text-teal-200"
                  >
                    Use {connectedWallet.walletName}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setKeysOpen(false);
                      setWalletModalOpen(true);
                    }}
                    className="cursor-pointer text-[11px] font-medium text-teal-300 hover:text-teal-200"
                  >
                    Connect
                  </button>
                )}
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Merchant</span>
                  <span className="font-mono text-zinc-100 tabular-nums">
                    {merchantBalance === "Unfunded"
                      ? "Auto-funded"
                      : merchantBalance === "Unavailable"
                      ? merchantBalance
                      : `${merchantBalance} XLM`}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-zinc-500">
                  {shortAddr(merchantKp.publicKey(), 8, 6)}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-zinc-400">Payer</span>
                  <span className="font-mono text-zinc-100 tabular-nums">
                    {payerBalance === "Unfunded"
                      ? "Auto-funded"
                      : payerBalance === "Unavailable"
                      ? payerBalance
                      : `${payerBalance} XLM`}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-zinc-500">
                  {shortAddr(payerKp.publicKey(), 8, 6)}
                </div>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  className="flex-1"
                  loading={fundingKeys}
                  onClick={handleFundBoth}
                >
                  Fund both
                </Button>
                <Button size="sm" variant="ghost" onClick={handleResetKeys}>
                  Reset
                </Button>
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );

  const navIcon = (id: ViewTab) => {
    if (id === "live") return <SplitFlowIcon className="h-4 w-4 shrink-0" />;
    if (id === "invoices") return <SquaresFour className="h-4 w-4 shrink-0" weight="duotone" />;
    return <PlusCircle className="h-4 w-4 shrink-0" weight="duotone" />;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col lg:flex-row">
        {!clientMode && (
          <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[#0c0f16] p-4 shadow-[inset_-1px_0_0_rgba(255,255,255,0.03)] lg:flex">
            <button
              type="button"
              onClick={() => {
                setTab("live");
                syncUrl(activeSplitterId, selectedInvoiceId, "live", false);
              }}
              className="mb-6 flex cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
            >
              <span className="flex items-center gap-2.5">
                <WeirMark className="h-7 w-7" />
                <span className="text-sm font-semibold tracking-tight text-white">
                  Splitweir
                </span>
              </span>
              <span className="rounded-md bg-teal-500/12 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-wider text-teal-300">
                Testnet
              </span>
            </button>

            <nav className="space-y-1">
              {TABS.map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id);
                      syncUrl(activeSplitterId, selectedInvoiceId, t.id, false);
                    }}
                    className={`relative flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                      active ? "text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        transition={{ type: "spring", stiffness: 450, damping: 36 }}
                        className="absolute inset-0 rounded-xl bg-white/[0.085] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      />
                    )}
                    <span className={`relative z-10 ${active ? "text-teal-300" : "text-zinc-500"}`}>
                      {navIcon(t.id)}
                    </span>
                    <span className="relative z-10">{t.label}</span>
                  </button>
                );
              })}
            </nav>

            {(splitterState?.invoices.length ?? 0) > 0 && (
              <div className="mt-7 flex min-h-0 flex-1 flex-col">
                <div className="mb-2 px-3 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Invoices
                </div>
                <div className="space-y-1 overflow-y-auto pr-1">
                  {splitterState?.invoices.map((inv) => {
                    const selected = tab === "live" && selectedInvoiceId === inv.id;
                    const statusTone =
                      inv.status === "Paid"
                        ? "text-teal-300/80"
                        : inv.status === "Cancelled"
                        ? "text-zinc-500"
                        : "text-amber-300";
                    return (
                      <button
                        key={String(inv.id)}
                        type="button"
                        onClick={() => {
                          setSelectedInvoiceId(inv.id);
                          setTab("live");
                          syncUrl(activeSplitterId, inv.id, "live", false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                          selected
                            ? "bg-teal-500/12 text-white"
                            : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                        }`}
                      >
                        <span className="truncate text-xs font-medium">{inv.memoLabel}</span>
                        <span className={`shrink-0 text-[10px] font-medium ${statusTone}`}>
                          {inv.status}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div ref={sidebarWalletRef} className="relative mt-auto pt-4">
              {renderWalletPopover("sidebar")}

              <div className="surface-tile space-y-2.5 rounded-2xl p-3">
                {activeMode === "wallet" && connectedWallet ? (
                  <button
                    type="button"
                    onClick={() => setKeysOpen((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className={`text-xs font-medium ${isWrongNetwork ? "text-amber-300" : "text-teal-300"}`}>
                        {connectedWallet.walletName}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-400">
                        {shortAddr(connectedWallet.address, 6, 4)}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-zinc-300 tabular-nums">
                      {walletBalance === "Unfunded" || walletBalance === "Unavailable"
                        ? walletBalance
                        : `${walletBalance}`}
                    </span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setKeysOpen((v) => !v)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                    >
                      <span className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                        <Key className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                        Demo Mode
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                        {payerBalance === "Unfunded"
                          ? "Auto-funded"
                          : payerBalance === "Unavailable"
                          ? payerBalance
                          : `${payerBalance} XLM`}
                      </span>
                    </button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        setKeysOpen(false);
                        setWalletModalOpen(true);
                      }}
                    >
                      <Wallet className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                      Connect Wallet
                    </Button>
                  </>
                )}
              </div>
            </div>
          </aside>
        )}

        <div className="flex min-h-screen min-w-0 flex-1 flex-col">
          <header
            className={`sticky top-0 z-30 overflow-x-clip bg-obsidian/85 backdrop-blur-md ${
              clientMode ? "block" : "lg:hidden"
            }`}
          >
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3.5 sm:px-6">
              <button
                type="button"
                onClick={() => {
                  setTab("live");
                  syncUrl(activeSplitterId, selectedInvoiceId, "live", clientMode);
                }}
                className="flex shrink-0 cursor-pointer items-center gap-2"
              >
                <WeirMark className="h-7 w-7" />
                <span className="hidden text-sm font-semibold tracking-tight text-white sm:inline">
                  Splitweir
                </span>
              </button>

              {clientMode ? (
                <span className="rounded-full bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-zinc-200">
                  Hosted Invoice
                </span>
              ) : (
                <nav className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.05] p-1">
                  {TABS.map((t) => {
                    const active = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setTab(t.id);
                          syncUrl(activeSplitterId, selectedInvoiceId, t.id, false);
                        }}
                        className={`relative cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                          active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="mobile-active-pill"
                            transition={{ type: "spring", stiffness: 450, damping: 36 }}
                            className="absolute inset-0 rounded-full bg-white/[0.11]"
                          />
                        )}
                        <span className="relative z-10">{t.shortLabel}</span>
                      </button>
                    );
                  })}
                </nav>
              )}

              <div ref={headerWalletRef} className="relative flex shrink-0 items-center gap-1.5">
                {activeMode === "wallet" && connectedWallet ? (
                  <button
                    type="button"
                    onClick={() => setKeysOpen((v) => !v)}
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full px-3 font-mono text-xs font-medium ${
                      isWrongNetwork
                        ? "bg-amber-500/14 text-amber-200"
                        : "bg-teal-500/14 text-teal-200"
                    }`}
                  >
                    <span>{shortAddr(connectedWallet.address, 4, 4)}</span>
                  </button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setKeysOpen(false);
                        setWalletModalOpen(true);
                      }}
                      className="rounded-full"
                    >
                      <Wallet className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                      <span className="hidden sm:inline">Connect</span>
                    </Button>
                    <button
                      type="button"
                      onClick={() => setKeysOpen((v) => !v)}
                      aria-label="Demo Testnet Keys"
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 text-xs font-medium text-zinc-300"
                    >
                      <Key className="h-3.5 w-3.5 text-zinc-400" weight="duotone" />
                    </button>
                  </>
                )}
                {renderWalletPopover("header")}
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-14 pt-6 sm:px-8 sm:pt-10">
            <AnimatePresence mode="wait">
              <motion.div
                key={clientMode ? "client-checkout" : tab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
              >
                {(clientMode || tab === "live") && (
                  <LiveSplitView
                    splitterId={activeSplitterId}
                    invoices={splitterState?.invoices ?? []}
                    activeInvoice={activeInvoice}
                    payerSigner={payerSigner}
                    merchantSigner={merchantSigner}
                    isOwner={isOwner}
                    signerMode={activeMode}
                    walletName={connectedWallet?.walletName ?? "Wallet"}
                    isWrongNetwork={isWrongNetwork}
                    isWalletUnfunded={isWalletUnfunded}
                    deposits={deposits}
                    isClientMode={clientMode}
                    isDemoSplitter={activeSplitterId === CONFIG.demoSplitterContractId}
                    loadingState={loadingState}
                    onSelectInvoice={(id) => {
                      setSelectedInvoiceId(id);
                      syncUrl(activeSplitterId, id, "live", clientMode);
                    }}
                    onGoToInvoices={() => {
                      setClientMode(false);
                      setTab("invoices");
                      syncUrl(activeSplitterId, null, "invoices", false);
                    }}
                    onCreateOwn={() => {
                      setClientMode(false);
                      setTab("deploy");
                      syncUrl(activeSplitterId, null, "deploy", false);
                    }}
                    onToggleClientMode={() => {
                      setClientMode(true);
                      syncUrl(activeSplitterId, selectedInvoiceId, "live", true);
                    }}
                    onOpenWalletModal={() => setWalletModalOpen(true)}
                    onPaymentComplete={async () => {
                      await Promise.all([
                        refreshState(),
                        refreshEvents(),
                        refreshBalances(),
                      ]);
                    }}
                    onEnsurePayerFunded={ensurePayerFunded}
                    onEnsureMerchantFunded={ensureMerchantFunded}
                  />
                )}

                {!clientMode && tab === "invoices" && (
                  <Suspense fallback={<DashboardSkeleton />}>
                    <InvoicesView
                      splitterState={splitterState}
                      activeSplitterId={activeSplitterId}
                      merchantSigner={merchantSigner}
                      signerMode={activeMode}
                      walletName={connectedWallet?.walletName ?? "Wallet"}
                      isWrongNetwork={isWrongNetwork}
                      deposits={deposits}
                      pendingDeposits={pendingDeposits}
                      eventsError={eventsError}
                      loadingState={loadingState}
                      loadingEvents={loadingEvents}
                      onOpenInvoice={(id) => {
                        setSelectedInvoiceId(id);
                        setTab("live");
                        syncUrl(activeSplitterId, id, "live", false);
                      }}
                      onSelectSplitter={(id) => {
                        setActiveSplitterId(id);
                        syncUrl(id, null, "invoices", false);
                      }}
                      onCreateNew={() => {
                        setTab("deploy");
                        syncUrl(activeSplitterId, null, "deploy", false);
                      }}
                      onDeployOwn={() => {
                        setTab("deploy");
                        syncUrl(activeSplitterId, null, "deploy", false);
                      }}
                      onRefresh={async () => {
                        await Promise.all([refreshState(), refreshBalances()]);
                      }}
                      onRefreshEvents={refreshEvents}
                      onEnsureMerchantFunded={ensureMerchantFunded}
                    />
                  </Suspense>
                )}

                {!clientMode && tab === "deploy" && (
                  <Suspense fallback={<CreateSkeleton />}>
                    <DeployStudio
                      splitterState={splitterState}
                      activeSplitterId={activeSplitterId}
                      merchantSigner={merchantSigner}
                      defaultSecondaryAddress="GAYMQ2WD55FEED627IRR2UPNAXER4DVGYWMTYIHAAX6VGHKKFHSS7CYA"
                      signerMode={activeMode}
                      walletName={connectedWallet?.walletName ?? "Wallet"}
                      isWrongNetwork={isWrongNetwork}
                      isWalletUnfunded={isWalletUnfunded}
                      onSelectSplitter={(id) => {
                        setActiveSplitterId(id);
                        syncUrl(id, null, "deploy", false);
                      }}
                      onInvoiceCreated={async (id) => {
                        await Promise.all([refreshState(), refreshBalances()]);
                        setSelectedInvoiceId(id);
                        setTab("live");
                        syncUrl(activeSplitterId, id, "live", false);
                      }}
                      onEnsureMerchantFunded={ensureMerchantFunded}
                    />
                  </Suspense>
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-center gap-2 px-4 py-5 text-[11px] text-zinc-500">
            <span>Protocol 30 CAP-84 · Non-custodial</span>
            <AddressChip
              value={CONFIG.factoryContractId}
              label={`Factory ${shortAddr(CONFIG.factoryContractId, 5, 4)}`}
              href={EXPLORER_CONTRACT_URL(CONFIG.factoryContractId)}
              className="text-[11px]"
            />
            {clientMode && (
              <button
                type="button"
                onClick={() => {
                  setClientMode(false);
                  setTab("invoices");
                  syncUrl(activeSplitterId, null, "invoices", false);
                }}
                className="ml-1 cursor-pointer rounded-full bg-white/[0.05] px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:bg-white/[0.1] hover:text-teal-300"
              >
                Open Merchant Dashboard
              </button>
            )}
          </footer>
        </div>

        <WalletModal
          open={walletModalOpen}
          onClose={() => setWalletModalOpen(false)}
          onConnected={handleWalletConnected}
          onUseDemo={() => {
            setWalletMode("demo");
            setKeysOpen(true);
          }}
        />
      </div>
    </MotionConfig>
  );
}
