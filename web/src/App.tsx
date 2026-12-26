import { useCallback, useEffect, useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Key, Wallet } from "@phosphor-icons/react";
import { CONFIG, EXPLORER_CONTRACT_URL, shortAddr } from "./lib/config";
import {
  type MuxedDepositEvent,
  type SplitterState,
  fetchAccountXlmBalance,
  fetchMuxedDepositEvents,
  fetchSplitterState,
  fundWithFriendbot,
  isValidContractId,
} from "./lib/stellar";
import { LiveSplitView } from "./components/LiveSplitView";
import { InvoicesView } from "./components/InvoicesView";
import { DeployStudio } from "./components/DeployStudio";
import { AddressChip, Button, Tooltip } from "./components/ui/Primitives";

const STORAGE_MERCHANT = "splitweir_demo_merchant_seed";
const STORAGE_PAYER = "splitweir_demo_payer_seed";

type ViewTab = "live" | "invoices" | "deploy";

const TABS: { id: ViewTab; label: string }[] = [
  { id: "live", label: "Try Live" },
  { id: "invoices", label: "Invoices" },
  { id: "deploy", label: "Deploy" },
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
  const initialSplitter =
    initialParams.get("splitter") && isValidContractId(initialParams.get("splitter")!)
      ? initialParams.get("splitter")!
      : CONFIG.demoSplitterContractId;
  const initialInvoiceParam = initialParams.get("invoice");

  const [tab, setTab] = useState<ViewTab>("live");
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
  const [keysOpen, setKeysOpen] = useState(false);
  const [fundingKeys, setFundingKeys] = useState(false);

  const [splitterState, setSplitterState] = useState<SplitterState | null>(null);
  const [deposits, setDeposits] = useState<MuxedDepositEvent[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const syncUrl = useCallback(
    (splitterId: string, invoiceId: bigint | null, view: ViewTab) => {
      const url = new URL(window.location.href);
      url.searchParams.set("splitter", splitterId);
      if (view === "live" && invoiceId !== null) {
        url.searchParams.set("invoice", String(invoiceId));
      } else {
        url.searchParams.delete("invoice");
      }
      window.history.replaceState({}, "", url.toString());
    },
    []
  );

  const refreshBalances = useCallback(async () => {
    const [m, p] = await Promise.all([
      fetchAccountXlmBalance(merchantKp.publicKey()),
      fetchAccountXlmBalance(payerKp.publicKey()),
    ]);
    setMerchantBalance(m);
    setPayerBalance(p);
  }, [merchantKp, payerKp]);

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
      const evs = await fetchMuxedDepositEvents(
        activeSplitterId,
        CONFIG.nativeXlmSacId
      );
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

  const ensureMerchantFunded = useCallback(async () => {
    const bal = await fetchAccountXlmBalance(merchantKp.publicKey());
    if (bal === "Unfunded" || bal === "0") {
      await fundWithFriendbot(merchantKp.publicKey());
      await refreshBalances();
    }
  }, [merchantKp, refreshBalances]);

  const ensurePayerFunded = useCallback(async () => {
    const bal = await fetchAccountXlmBalance(payerKp.publicKey());
    if (bal === "Unfunded" || bal === "0") {
      await fundWithFriendbot(payerKp.publicKey());
      await refreshBalances();
    }
  }, [payerKp, refreshBalances]);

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
        <header className="sticky top-0 z-30 bg-obsidian/80 backdrop-blur-md overflow-x-clip">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-4 sm:gap-3 sm:px-6">
            <button
              type="button"
              onClick={() => {
                setTab("live");
                syncUrl(activeSplitterId, selectedInvoiceId, "live");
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

            <nav className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.045] p-1 ring-1 ring-white/[0.06] sm:gap-1">
              {TABS.map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id);
                      syncUrl(activeSplitterId, selectedInvoiceId, t.id);
                    }}
                    className={`relative whitespace-nowrap cursor-pointer rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3.5 ${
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

            <div className="relative shrink-0">
              <Tooltip
                align="right"
                side="bottom"
                content={keysOpen ? "" : "Auto-funded Testnet wallets stored in this browser tab only."}
              >
                <button
                  type="button"
                  onClick={() => setKeysOpen((v) => !v)}
                  aria-label="Session Testnet Keys"
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.045] px-2.5 text-xs font-medium text-zinc-300 ring-1 ring-white/[0.07] transition-colors hover:bg-white/[0.09] hover:text-white sm:px-3"
                >
                  <Key className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                  <span className="hidden sm:inline">Keys</span>
                </button>
              </Tooltip>

              <AnimatePresence>
                {keysOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-72 rounded-2xl bg-raised p-4 shadow-2xl shadow-black/60 ring-1 ring-white/[0.09]"
                  >
                    <div className="mb-3 flex items-center gap-2 text-xs font-medium text-zinc-200">
                      <Wallet className="h-3.5 w-3.5 text-teal-400" weight="duotone" />
                      Session Testnet Keys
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
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
            >
              {tab === "live" && (
                <LiveSplitView
                  splitterId={activeSplitterId}
                  invoices={splitterState?.invoices ?? []}
                  activeInvoice={activeInvoice}
                  payerKeypair={payerKp}
                  loadingState={loadingState}
                  onSelectInvoice={(id) => {
                    setSelectedInvoiceId(id);
                    syncUrl(activeSplitterId, id, "live");
                  }}
                  onGoToInvoices={() => {
                    setTab("invoices");
                    syncUrl(activeSplitterId, null, "invoices");
                  }}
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

              {tab === "invoices" && (
                <InvoicesView
                  splitterState={splitterState}
                  activeSplitterId={activeSplitterId}
                  merchantKeypair={merchantKp}
                  deposits={deposits}
                  eventsError={eventsError}
                  loadingState={loadingState}
                  loadingEvents={loadingEvents}
                  onOpenInvoice={(id) => {
                    setSelectedInvoiceId(id);
                    setTab("live");
                    syncUrl(activeSplitterId, id, "live");
                  }}
                  onSelectSplitter={(id) => {
                    setActiveSplitterId(id);
                    syncUrl(id, null, "invoices");
                  }}
                  onRefresh={async () => {
                    await Promise.all([refreshState(), refreshBalances()]);
                  }}
                  onRefreshEvents={refreshEvents}
                  onEnsureMerchantFunded={ensureMerchantFunded}
                />
              )}

              {tab === "deploy" && (
                <DeployStudio
                  splitterState={splitterState}
                  activeSplitterId={activeSplitterId}
                  merchantKeypair={merchantKp}
                  payerPublicKey={payerKp.publicKey()}
                  onSelectSplitter={(id) => {
                    setActiveSplitterId(id);
                    syncUrl(id, null, "deploy");
                  }}
                  onInvoiceCreated={async (id) => {
                    await Promise.all([refreshState(), refreshBalances()]);
                    setSelectedInvoiceId(id);
                    setTab("live");
                    syncUrl(activeSplitterId, id, "live");
                  }}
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
        </footer>
      </div>
    </MotionConfig>
  );
}
