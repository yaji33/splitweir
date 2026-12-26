import { useCallback, useEffect, useMemo, useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Key, Wallet, Warning } from "@phosphor-icons/react";
import {
  CONFIG,
  DEMO_RECIPIENT_ROLES,
  EXPLORER_CONTRACT_URL,
  shortAddr,
} from "./lib/config";
import {
  type MuxedDepositEvent,
  type SplitterState,
  fetchAccountXlmBalance,
  fetchMuxedDepositEvents,
  fetchSplitterState,
  fundWithFriendbot,
  isValidContractId,
  keypairSigner,
} from "./lib/stellar";
import {
  checkFreighter,
  connectFreighter,
  createFreighterSigner,
} from "./lib/wallet";
import { LiveSplitView } from "./components/LiveSplitView";
import { InvoicesView } from "./components/InvoicesView";
import { DeployStudio } from "./components/DeployStudio";
import { AddressChip, Button, Tooltip } from "./components/ui/Primitives";

const STORAGE_MERCHANT = "splitweir_demo_merchant_seed";
const STORAGE_PAYER = "splitweir_demo_payer_seed";
const STORAGE_ROLES = "splitweir_roles_v1";

type ViewTab = "live" | "invoices" | "deploy";

const TABS: { id: ViewTab; label: string }[] = [
  { id: "live", label: "Checkout" },
  { id: "invoices", label: "Dashboard" },
  { id: "deploy", label: "Create" },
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

function loadRolesMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(STORAGE_ROLES);
    if (raw) return JSON.parse(raw) as Record<string, string[]>;
  } catch {
  }
  return {};
}

function parseUrlRoles(raw: string | null): string[] | null {
  if (!raw) return null;
  const items = raw
    .split(",")
    .slice(0, 10)
    .map((r) => r.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 24));
  return items.some((r) => r.length > 0) ? items : null;
}

export default function App() {
  const initialParams = new URLSearchParams(window.location.search);
  const initialSplitter =
    initialParams.get("splitter") && isValidContractId(initialParams.get("splitter")!)
      ? initialParams.get("splitter")!
      : CONFIG.demoSplitterContractId;
  const initialInvoiceParam = initialParams.get("invoice");
  const initialClientMode = initialParams.get("mode") === "pay";
  const initialUrlRoles = parseUrlRoles(initialParams.get("roles"));

  const [tab, setTab] = useState<ViewTab>("live");
  const [clientMode, setClientMode] = useState(initialClientMode);
  const [activeSplitterId, setActiveSplitterId] = useState(initialSplitter);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<bigint | null>(() => {
    if (initialInvoiceParam && /^\d+$/.test(initialInvoiceParam)) {
      return BigInt(initialInvoiceParam);
    }
    return CONFIG.defaultOpenInvoiceId;
  });

  const [rolesMap, setRolesMap] = useState<Record<string, string[]>>(loadRolesMap);

  const [merchantKp, setMerchantKp] = useState<Keypair>(() =>
    getOrCreateKeypair(STORAGE_MERCHANT)
  );
  const [payerKp, setPayerKp] = useState<Keypair>(() =>
    getOrCreateKeypair(STORAGE_PAYER)
  );
  const [merchantBalance, setMerchantBalance] = useState<string>("—");
  const [payerBalance, setPayerBalance] = useState<string>("—");

  const [freighterAddr, setFreighterAddr] = useState<string | null>(null);
  const [freighterNetwork, setFreighterNetwork] = useState<string | null>(null);
  const [freighterBalance, setFreighterBalance] = useState<string>("—");
  const [freighterError, setFreighterError] = useState<string | null>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);
  const [walletMode, setWalletMode] = useState<"freighter" | "demo">("demo");

  const [keysOpen, setKeysOpen] = useState(false);
  const [fundingKeys, setFundingKeys] = useState(false);

  const [splitterState, setSplitterState] = useState<SplitterState | null>(null);
  const [deposits, setDeposits] = useState<MuxedDepositEvent[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const activeMode: "freighter" | "demo" =
    walletMode === "freighter" && freighterAddr ? "freighter" : "demo";

  const merchantSigner = useMemo(
    () =>
      activeMode === "freighter" && freighterAddr
        ? createFreighterSigner(freighterAddr)
        : keypairSigner(merchantKp),
    [activeMode, freighterAddr, merchantKp]
  );

  const payerSigner = useMemo(
    () =>
      activeMode === "freighter" && freighterAddr
        ? createFreighterSigner(freighterAddr)
        : keypairSigner(payerKp),
    [activeMode, freighterAddr, payerKp]
  );

  const isWrongNetwork =
    activeMode === "freighter" &&
    freighterNetwork !== null &&
    freighterNetwork.toUpperCase() !== "TESTNET";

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

  const saveInvoiceRoles = useCallback(
    (splitterId: string, invoiceId: bigint, roles: string[]) => {
      const key = `${splitterId}:${String(invoiceId)}`;
      setRolesMap((prev) => {
        const next = { ...prev, [key]: roles };
        try {
          localStorage.setItem(STORAGE_ROLES, JSON.stringify(next));
        } catch {
        }
        return next;
      });
    },
    []
  );

  const getRecipientRoles = useCallback(
    (splitterId: string, invoiceId: bigint): string[] | undefined => {
      const saved = rolesMap[`${splitterId}:${String(invoiceId)}`];
      if (saved && saved.some((r) => r.trim().length > 0)) return saved;
      if (
        initialUrlRoles &&
        splitterId === initialSplitter &&
        initialInvoiceParam &&
        String(invoiceId) === initialInvoiceParam
      ) {
        return initialUrlRoles;
      }
      if (splitterId === CONFIG.demoSplitterContractId) {
        return DEMO_RECIPIENT_ROLES;
      }
      return undefined;
    },
    [rolesMap, initialUrlRoles, initialSplitter, initialInvoiceParam]
  );

  useEffect(() => {
    void (async () => {
      const status = await checkFreighter();
      if (status.address) {
        setFreighterAddr(status.address);
        setFreighterNetwork(status.network);
        setWalletMode("freighter");
      }
    })();
  }, []);

  const refreshBalances = useCallback(async () => {
    const [m, p, f] = await Promise.all([
      fetchAccountXlmBalance(merchantKp.publicKey()),
      fetchAccountXlmBalance(payerKp.publicKey()),
      freighterAddr ? fetchAccountXlmBalance(freighterAddr) : Promise.resolve("—"),
    ]);
    setMerchantBalance(m);
    setPayerBalance(p);
    setFreighterBalance(f);
  }, [merchantKp, payerKp, freighterAddr]);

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
      const evs = await fetchMuxedDepositEvents(activeSplitterId, tokenIds);
      setDeposits(evs);
    } catch (err) {
      setDeposits([]);
      setEventsError(err instanceof Error ? err.message : String(err));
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

  const handleConnectFreighter = async () => {
    setFreighterError(null);
    setConnectingWallet(true);
    try {
      const res = await connectFreighter();
      setFreighterAddr(res.address);
      setFreighterNetwork(res.network);
      setWalletMode("freighter");
      setKeysOpen(false);
      const bal = await fetchAccountXlmBalance(res.address);
      setFreighterBalance(bal);
    } catch (err) {
      setFreighterError(err instanceof Error ? err.message : String(err));
      setKeysOpen(true);
    } finally {
      setConnectingWallet(false);
    }
  };

  const ensureMerchantFunded = useCallback(async () => {
    if (activeMode === "freighter") return;
    const bal = await fetchAccountXlmBalance(merchantKp.publicKey());
    if (bal === "Unfunded" || bal === "0") {
      await fundWithFriendbot(merchantKp.publicKey());
      await refreshBalances();
    }
  }, [activeMode, merchantKp, refreshBalances]);

  const ensurePayerFunded = useCallback(async () => {
    if (activeMode === "freighter") return;
    const bal = await fetchAccountXlmBalance(payerKp.publicKey());
    if (bal === "Unfunded" || bal === "0") {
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

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 overflow-x-clip bg-obsidian/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-4 sm:gap-3 sm:px-6">
            <button
              type="button"
              onClick={() => {
                setTab("live");
                syncUrl(activeSplitterId, selectedInvoiceId, "live", clientMode);
              }}
              className="flex shrink-0 cursor-pointer items-center gap-2.5"
            >
              <svg
                viewBox="0 0 32 32"
                className="h-7 w-7 shrink-0"
                aria-hidden="true"
              >
                <rect width="32" height="32" rx="8" fill="#171a21" />
                <path
                  d="M7 16h6c3 0 4-6 8-6h4M13 16c3 0 4 6 8 6h4"
                  stroke="#14b8a6"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  fill="none"
                />
                <circle cx="7" cy="16" r="2.1" fill="#14b8a6" />
                <circle cx="25" cy="10" r="1.9" fill="#5eead4" />
                <circle cx="25" cy="22" r="1.9" fill="#2dd4bf" />
              </svg>
              <span className="hidden text-sm font-semibold tracking-tight text-white sm:inline">
                Splitweir
              </span>
            </button>

            {clientMode ? (
              <span className="rounded-full bg-white/[0.045] px-3 py-1 text-[11px] font-medium text-zinc-300 ring-1 ring-white/[0.06]">
                Hosted Invoice
              </span>
            ) : (
              <nav className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.045] p-1 ring-1 ring-white/[0.06] sm:gap-1">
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
                      className={`relative cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3.5 ${
                        active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="active-nav-pill"
                          transition={{ type: "spring", stiffness: 450, damping: 36 }}
                          className="absolute inset-0 rounded-full bg-white/[0.11]"
                        />
                      )}
                      <span className="relative z-10">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            )}

            <div className="relative flex shrink-0 items-center gap-1.5">
              {activeMode === "freighter" && freighterAddr ? (
                <button
                  type="button"
                  onClick={() => setKeysOpen((v) => !v)}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-teal-500/12 px-2.5 font-mono text-xs font-medium text-teal-200 ring-1 ring-teal-500/30 transition-colors hover:bg-teal-500/20 sm:px-3"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isWrongNetwork ? "bg-amber-400" : "bg-teal-400"
                    }`}
                  />
                  <span>{shortAddr(freighterAddr, 4, 4)}</span>
                </button>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={connectingWallet}
                    onClick={() => void handleConnectFreighter()}
                    className="rounded-full"
                  >
                    <Wallet className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                    <span className="hidden sm:inline">Connect</span>
                  </Button>
                  <Tooltip
                    align="right"
                    side="bottom"
                    content={keysOpen ? "" : "Auto-funded Testnet demo wallets stored in this browser tab."}
                  >
                    <button
                      type="button"
                      onClick={() => setKeysOpen((v) => !v)}
                      aria-label="Demo Testnet Keys"
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.045] px-2.5 text-xs font-medium text-zinc-300 ring-1 ring-white/[0.07] transition-colors hover:bg-white/[0.09] hover:text-white"
                    >
                      <Key className="h-3.5 w-3.5 text-zinc-400" weight="duotone" />
                      <span className="hidden sm:inline">Demo</span>
                    </button>
                  </Tooltip>
                </>
              )}

              <AnimatePresence>
                {keysOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-raised p-4 shadow-2xl shadow-black/60 ring-1 ring-white/[0.09]"
                  >
                    {freighterError && (
                      <div className="mb-3 rounded-xl bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200 ring-1 ring-rose-500/20">
                        {freighterError}
                      </div>
                    )}

                    {activeMode === "freighter" && freighterAddr ? (
                      <div className="space-y-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-zinc-200">Freighter Wallet</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              isWrongNetwork
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-teal-500/15 text-teal-300"
                            }`}
                          >
                            {freighterNetwork || "UNKNOWN"}
                          </span>
                        </div>
                        {isWrongNetwork && (
                          <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
                            <Warning className="h-3.5 w-3.5 shrink-0" weight="duotone" />
                            Switch Freighter to Testnet.
                          </div>
                        )}
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-zinc-400">{shortAddr(freighterAddr, 7, 5)}</span>
                          <span className="text-zinc-200 tabular-nums">
                            {freighterBalance === "Unfunded" || freighterBalance === "Unavailable"
                              ? freighterBalance
                              : `${freighterBalance} XLM`}
                          </span>
                        </div>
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
                            Use Demo Mode
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setFreighterAddr(null);
                              setFreighterNetwork(null);
                              setWalletMode("demo");
                              setKeysOpen(false);
                            }}
                          >
                            Disconnect
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="mb-3 flex items-center justify-between gap-2 text-xs font-medium text-zinc-200">
                          <span className="inline-flex items-center gap-2">
                            <Wallet className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                            Demo Testnet Keys
                          </span>
                          {freighterAddr && (
                            <button
                              type="button"
                              onClick={() => {
                                setWalletMode("freighter");
                                setKeysOpen(false);
                              }}
                              className="cursor-pointer text-[11px] font-medium text-teal-300 hover:text-teal-200"
                            >
                              Use Freighter
                            </button>
                          )}
                        </div>
                        <div className="space-y-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-zinc-400">Merchant</span>
                            <span className="font-mono text-zinc-200 tabular-nums">
                              {merchantBalance === "Unfunded" || merchantBalance === "Unavailable"
                                ? merchantBalance
                                : `${merchantBalance} XLM`}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-zinc-500">
                            {shortAddr(merchantKp.publicKey(), 8, 6)}
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-zinc-400">Payer</span>
                            <span className="font-mono text-zinc-200 tabular-nums">
                              {payerBalance === "Unfunded" || payerBalance === "Unavailable"
                                ? payerBalance
                                : `${payerBalance} XLM`}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-zinc-500">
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
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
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
                  signerMode={activeMode}
                  isWrongNetwork={isWrongNetwork}
                  deposits={deposits}
                  isClientMode={clientMode}
                  recipientRoles={
                    activeInvoice
                      ? getRecipientRoles(activeSplitterId, activeInvoice.id)
                      : undefined
                  }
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
                  onToggleClientMode={() => {
                    setClientMode(true);
                    syncUrl(activeSplitterId, selectedInvoiceId, "live", true);
                  }}
                  onConnectFreighter={handleConnectFreighter}
                  onPaymentComplete={async () => {
                    await Promise.all([
                      refreshState(),
                      refreshEvents(),
                      refreshBalances(),
                    ]);
                  }}
                  onEnsurePayerFunded={ensurePayerFunded}
                />
              )}

              {!clientMode && tab === "invoices" && (
                <InvoicesView
                  splitterState={splitterState}
                  activeSplitterId={activeSplitterId}
                  merchantSigner={merchantSigner}
                  signerMode={activeMode}
                  isWrongNetwork={isWrongNetwork}
                  deposits={deposits}
                  eventsError={eventsError}
                  loadingState={loadingState}
                  loadingEvents={loadingEvents}
                  getRecipientRoles={getRecipientRoles}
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
              )}

              {!clientMode && tab === "deploy" && (
                <DeployStudio
                  splitterState={splitterState}
                  activeSplitterId={activeSplitterId}
                  merchantSigner={merchantSigner}
                  defaultSecondaryAddress={
                    activeMode === "freighter" ? payerKp.publicKey() : payerKp.publicKey()
                  }
                  signerMode={activeMode}
                  isWrongNetwork={isWrongNetwork}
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
                  onSaveInvoiceRoles={saveInvoiceRoles}
                  onEnsureMerchantFunded={ensureMerchantFunded}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-center gap-2 px-4 py-6 text-[11px] text-zinc-500">
          <span>Stellar Testnet · Protocol 30 CAP-84 · Non-custodial</span>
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
              className="ml-1 cursor-pointer text-[11px] text-zinc-400 underline decoration-zinc-700 underline-offset-2 transition-colors hover:text-teal-300"
            >
              Open Merchant Dashboard
            </button>
          )}
        </footer>
      </div>
    </MotionConfig>
  );
}
