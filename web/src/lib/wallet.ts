import {
  getAddress,
  getNetworkDetails,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/freighter-api";
import type { WalletSigner } from "./stellar";

export interface FreighterStatus {
  installed: boolean;
  address: string | null;
  network: string | null;
  networkPassphrase: string | null;
}

function formatError(err: unknown): string {
  if (!err) return "Wallet request rejected.";
  if (typeof err === "string") return err;
  if (typeof err === "object" && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return String(err);
}

export async function checkFreighter(): Promise<FreighterStatus> {
  try {
    const conn = await isConnected();
    if (!conn.isConnected) {
      return { installed: false, address: null, network: null, networkPassphrase: null };
    }
    const allowed = await isAllowed();
    if (!allowed.isAllowed) {
      return { installed: true, address: null, network: null, networkPassphrase: null };
    }
    const [addrRes, netRes] = await Promise.all([getAddress(), getNetworkDetails()]);
    const address = addrRes.error || !addrRes.address ? null : addrRes.address;
    const network = netRes.error || !netRes.network ? null : netRes.network;
    const networkPassphrase =
      netRes.error || !netRes.networkPassphrase ? null : netRes.networkPassphrase;
    return { installed: true, address, network, networkPassphrase };
  } catch {
    return { installed: false, address: null, network: null, networkPassphrase: null };
  }
}

export async function connectFreighter(): Promise<{
  address: string;
  network: string;
  networkPassphrase: string;
}> {
  const conn = await isConnected();
  if (!conn.isConnected) {
    throw new Error("Freighter extension not detected. Install Freighter or use Demo Mode.");
  }
  const access = await requestAccess();
  if (access.error || !access.address) {
    throw new Error(formatError(access.error ?? "Access denied in Freighter."));
  }
  const net = await getNetworkDetails();
  if (net.error) {
    throw new Error(formatError(net.error));
  }
  return {
    address: access.address,
    network: net.network || "UNKNOWN",
    networkPassphrase: net.networkPassphrase || "",
  };
}

export function createFreighterSigner(address: string): WalletSigner {
  return {
    publicKey: address,
    signXdr: async (xdr: string, networkPassphrase: string) => {
      const res = await signTransaction(xdr, { networkPassphrase, address });
      if (res.error || !res.signedTxXdr) {
        throw new Error(formatError(res.error ?? "Transaction signing cancelled."));
      }
      return res.signedTxXdr;
    },
  };
}
