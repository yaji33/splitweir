import { useCallback, useEffect, useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { ChevronDown, ChevronUp, KeyRound, RefreshCw } from "lucide-react";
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
import { MerchantStudio } from "./components/MerchantStudio";
import { CheckoutSheet } from "./components/CheckoutSheet";

const STORAGE_MERCHANT = "muxpay_demo_merchant_seed";
const STORAGE_PAYER = "muxpay_demo_payer_seed";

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

  const [tab, setTab] = useState<"studio" | "checkout">(
    initialInvoiceParam ? "checkout" : "studio"
  );
  const [activeSplitterId, setActiveSplitterId] = useState(initialSplitter);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<bigint | null>(() => {
    if (initialInvoiceParam && /^\d+$/.test(initialInvoiceParam)) {
      return BigInt(initialInvoiceParam);
    }
    return null;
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
    (splitterId: string, invoiceId: bigint | null, view: "studio" | "checkout") => {
      const url = new URL(window.location.href);
      url.searchParams.set("splitter", splitterId);
      if (view === "checkout" && invoiceId !== null) {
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
        return next.invoices[0]?.id ?? null;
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

  const selectedInvoice =
    splitterState?.invoices.find((i) => i.id === selectedInvoiceId) ?? null;

  return (
    <div className="min-h-screen bg-parchment text-ink">
      <header className="border-b border-hairline bg-sheet">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-ink text-xs font-bold text-white font-mono">
              W
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-ink">
                  MuxPay
                </span>
                <span className="rounded-full bg-linen px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                  Testnet · Protocol 30
                </span>
              </div>
              <p className="text-[11px] text-ink-subtle">
                Memo-free CAP-84 invoice links &amp; auto-split router
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-full bg-linen p-1">
            <button
              type="button"
              onClick={() => {
                setTab("studio");
                syncUrl(activeSplitterId, null, "studio");
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === "studio"
                  ? "bg-sheet text-ink border border-hairline"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Merchant Studio
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("checkout");
                syncUrl(activeSplitterId, selectedInvoiceId, "checkout");
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === "checkout"
                  ? "bg-sheet text-ink border border-hairline"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Checkout
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setKeysOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong px-3 py-1.5 text-xs font-medium text-ink hover:bg-linen cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-emerald-ink" strokeWidth={1.75} />
            Demo Keys
            {keysOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-ink-muted" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
            )}
          </button>
        </div>

        {keysOpen && (
          <div className="border-t border-hairline bg-parchment px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 sm:gap-6">
                <div>
                  <span className="font-medium text-ink">
                    Demo Merchant (sessionStorage)
                  </span>
                  <div className="mt-0.5 flex items-center gap-2 font-mono text-ink-muted tabular-nums">
                    <span>{shortAddr(merchantKp.publicKey(), 7, 6)}</span>
                    <strong className="text-ink">
                      {merchantBalance === "Unfunded" || merchantBalance === "Unavailable"
                        ? merchantBalance
                        : `${merchantBalance} XLM`}
                    </strong>
                  </div>
                </div>
                <div>
                  <span className="font-medium text-ink">
                    Demo Payer (sessionStorage)
                  </span>
                  <div className="mt-0.5 flex items-center gap-2 font-mono text-ink-muted tabular-nums">
                    <span>{shortAddr(payerKp.publicKey(), 7, 6)}</span>
                    <strong className="text-ink">
                      {payerBalance === "Unfunded" || payerBalance === "Unavailable"
                        ? payerBalance
                        : `${payerBalance} XLM`}
                    </strong>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={fundingKeys}
                  onClick={handleFundBoth}
                  className="btn-primary py-1.5 text-xs"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${fundingKeys ? "animate-spin" : ""}`}
                  />
                  {fundingKeys ? "Funding…" : "Fund via Friendbot"}
                </button>
                <button
                  type="button"
                  onClick={handleResetKeys}
                  className="btn-secondary py-1.5 text-xs"
                >
                  Reset Keys
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {tab === "studio" ? (
          <MerchantStudio
            splitterState={splitterState}
            activeSplitterId={activeSplitterId}
            merchantKeypair={merchantKp}
            payerPublicKey={payerKp.publicKey()}
            deposits={deposits}
            eventsError={eventsError}
            loadingState={loadingState}
            loadingEvents={loadingEvents}
            onSelectSplitter={(id) => {
              setActiveSplitterId(id);
              syncUrl(id, null, "studio");
            }}
            onOpenCheckout={(id) => {
              setSelectedInvoiceId(id);
              setTab("checkout");
              syncUrl(activeSplitterId, id, "checkout");
            }}
            onRefresh={async () => {
              await Promise.all([refreshState(), refreshBalances()]);
            }}
            onRefreshEvents={refreshEvents}
            onEnsureMerchantFunded={ensureMerchantFunded}
          />
        ) : (
          <CheckoutSheet
            splitterId={activeSplitterId}
            invoice={selectedInvoice}
            payerKeypair={payerKp}
            onBackToStudio={() => {
              setTab("studio");
              syncUrl(activeSplitterId, null, "studio");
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
      </main>

      <footer className="border-t border-hairline px-4 py-6 text-center text-xs text-ink-subtle sm:px-6">
        Non-custodial Stellar Testnet demo using CAP-84{" "}
        <code className="font-mono text-ink-muted">W…</code> muxed contract
        addresses. Ephemeral demo keys live in browser{" "}
        <code className="font-mono text-ink-muted">sessionStorage</code> only.
        Factory:{" "}
        <a
          href={EXPLORER_CONTRACT_URL(CONFIG.factoryContractId)}
          target="_blank"
          rel="noreferrer"
          className="font-mono text-ink-muted underline hover:text-emerald-ink"
        >
          {shortAddr(CONFIG.factoryContractId, 6, 5)}
        </a>
        .
      </footer>
    </div>
  );
}
