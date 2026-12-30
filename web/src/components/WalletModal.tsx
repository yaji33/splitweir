import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, CircleNotch, Key, Wallet, X } from "@phosphor-icons/react";
import {
  type ConnectedWallet,
  type WalletOption,
  connectWalletById,
  listWalletOptions,
} from "../lib/wallet";
import { formatError } from "../lib/errors";
import { Button } from "./ui/Primitives";

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  onConnected: (wallet: ConnectedWallet) => void;
  onUseDemo: () => void;
}

export function WalletModal({
  open,
  onClose,
  onConnected,
  onUseDemo,
}: WalletModalProps) {
  const [options, setOptions] = useState<WalletOption[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setLoadingList(true);
    void listWalletOptions()
      .then((list) => setOptions(list))
      .catch((err) =>
        setErrorMsg(err instanceof Error ? err.message : "Failed to load wallets.")
      )
      .finally(() => setLoadingList(false));

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleSelect = async (wallet: WalletOption) => {
    if (!wallet.isAvailable) {
      window.open(wallet.url, "_blank", "noopener,noreferrer");
      return;
    }
    setErrorMsg(null);
    setConnectingId(wallet.id);
    try {
      const connected = await connectWalletById(wallet.id, wallet.name);
      onConnected(connected);
      onClose();
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setConnectingId(null);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#161b26] p-6 text-zinc-100 shadow-[0_32px_80px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Connect Stellar Wallet
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Albedo works with zero install via browser popup.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close wallet picker"
                onClick={onClose}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" weight="bold" />
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {errorMsg}
              </div>
            )}

            <div className="mt-4 space-y-2">
              {loadingList ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="skeleton h-13 w-full rounded-2xl" />
                  ))}
                </div>
              ) : (
                options.map((w) => {
                  const busy = connectingId === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={connectingId !== null}
                      onClick={() => void handleSelect(w)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#1e2432] px-4 py-3 text-left transition-colors hover:bg-[#252c3d] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        {w.icon ? (
                          <img
                            src={w.icon}
                            alt=""
                            className="h-7 w-7 shrink-0 rounded-lg bg-white/5 object-contain p-0.5"
                          />
                        ) : (
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-teal-300">
                            <Wallet className="h-4 w-4" weight="duotone" />
                          </span>
                        )}
                        <span className="truncate text-sm font-medium text-zinc-100">
                          {w.name}
                        </span>
                      </span>

                      <span className="flex shrink-0 items-center gap-1.5">
                        {busy ? (
                          <CircleNotch className="h-4 w-4 animate-spin text-teal-300" weight="bold" />
                        ) : w.isWeb ? (
                          <span className="rounded-full bg-teal-500/18 px-2 py-0.5 text-[10px] font-medium text-teal-200">
                            Web popup
                          </span>
                        ) : w.isAvailable ? (
                          <span className="rounded-full bg-emerald-500/18 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                            Ready
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                            Install
                            <ArrowUpRight className="h-2.5 w-2.5" weight="bold" />
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-4 pt-2">
              <Button
                variant="ghost"
                size="md"
                className="w-full justify-center bg-[#10131a] text-zinc-300 hover:bg-[#1e2432] hover:text-white"
                onClick={() => {
                  onUseDemo();
                  onClose();
                }}
              >
                <Key className="h-4 w-4 text-teal-400" weight="duotone" />
                Continue with Demo Mode
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
