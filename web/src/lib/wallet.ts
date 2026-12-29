import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { ALBEDO_ID, AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import { RabetModule } from "@creit.tech/stellar-wallets-kit/modules/rabet";
import { LobstrModule } from "@creit.tech/stellar-wallets-kit/modules/lobstr";
import type { WalletSigner } from "./stellar";

export interface WalletOption {
  id: string;
  name: string;
  icon: string;
  url: string;
  isAvailable: boolean;
  isWeb: boolean;
}

export interface ConnectedWallet {
  address: string;
  walletId: string;
  walletName: string;
  network: string | null;
}

const STORAGE_WALLET = "splitweir_connected_wallet_v1";
let initialized = false;

function ensureKit(): void {
  if (initialized) return;
  StellarWalletsKit.init({
    network: Networks.TESTNET,
    modules: [
      new AlbedoModule(),
      new VarialModule(),
      new xBullModule(),
      new RabetModule(),
      new LobstrModule(),
    ],
  });
  initialized = true;
}

function formatWalletError(err: unknown): string {
  if (!err) return "Wallet request rejected.";
  if (typeof err === "string") return err;
  if (typeof err === "object" && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return String(err);
}

export async function listWalletOptions(): Promise<WalletOption[]> {
  ensureKit();
  const list = await StellarWalletsKit.refreshSupportedWallets();
  return list.map((w) => ({
    id: w.id,
    name: w.name,
    icon: w.icon,
    url: w.url,
    isAvailable: w.isAvailable || w.id === ALBEDO_ID,
    isWeb: w.id === ALBEDO_ID,
  }));
}

export async function connectWalletById(
  walletId: string,
  walletName: string
): Promise<ConnectedWallet> {
  ensureKit();
  try {
    StellarWalletsKit.setWallet(walletId);
    const { address } = await StellarWalletsKit.fetchAddress();
    if (!address) {
      throw new Error(`No address returned by ${walletName}.`);
    }
    let network: string | null = null;
    try {
      const net = await StellarWalletsKit.getNetwork();
      network = net.network || null;
    } catch {
      network = walletId === ALBEDO_ID ? "TESTNET" : null;
    }
    const wallet: ConnectedWallet = { address, walletId, walletName, network };
    try {
      localStorage.setItem(STORAGE_WALLET, JSON.stringify(wallet));
    } catch {
    }
    return wallet;
  } catch (err) {
    throw new Error(formatWalletError(err));
  }
}

export function restoreSavedWallet(): ConnectedWallet | null {
  try {
    const raw = localStorage.getItem(STORAGE_WALLET);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConnectedWallet> | null;
    if (
      !parsed ||
      typeof parsed.address !== "string" ||
      !parsed.address.startsWith("G") ||
      parsed.address.length !== 56 ||
      typeof parsed.walletId !== "string" ||
      typeof parsed.walletName !== "string"
    ) {
      localStorage.removeItem(STORAGE_WALLET);
      return null;
    }
    ensureKit();
    StellarWalletsKit.setWallet(parsed.walletId);
    return {
      address: parsed.address,
      walletId: parsed.walletId,
      walletName: parsed.walletName,
      network: typeof parsed.network === "string" ? parsed.network : null,
    };
  } catch {
    try {
      localStorage.removeItem(STORAGE_WALLET);
    } catch {
    }
    return null;
  }
}

export async function disconnectWallet(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_WALLET);
  } catch {
  }
  if (!initialized) return;
  try {
    await StellarWalletsKit.disconnect();
  } catch {
  }
}

export function createWalletSigner(address: string, walletId?: string): WalletSigner {
  ensureKit();
  if (walletId) {
    try {
      StellarWalletsKit.setWallet(walletId);
    } catch {
    }
  }
  return {
    publicKey: address,
    signXdr: async (xdr: string, networkPassphrase: string) => {
      try {
        if (walletId) StellarWalletsKit.setWallet(walletId);
        const res = await StellarWalletsKit.signTransaction(xdr, {
          networkPassphrase,
          address,
        });
        if (!res.signedTxXdr) {
          throw new Error("Transaction signing cancelled.");
        }
        return res.signedTxXdr;
      } catch (err) {
        throw new Error(formatWalletError(err));
      }
    },
  };
}
