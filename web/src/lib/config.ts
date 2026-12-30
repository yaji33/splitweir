const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

export const CONFIG = {
  network: env.VITE_STELLAR_NETWORK || "TESTNET",
  rpcUrl: env.VITE_STELLAR_RPC_URL || "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  networkPassphrase:
    env.VITE_STELLAR_NETWORK_PASSPHRASE || "Test SDF Network ; September 2015",
  factoryContractId:
    env.VITE_FACTORY_CONTRACT_ID ||
    "CACJCDYZTAM2WQVDLJ5O5ISY6VAYH5EK24FAHALR3ORQSIAMZW2UFEH2",
  demoSplitterContractId:
    env.VITE_DEMO_SPLITTER_CONTRACT_ID ||
    "CDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4POG",
  nativeXlmSacId:
    env.VITE_NATIVE_XLM_SAC_ID ||
    "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  testnetUsdcIssuer:
    "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  testnetUsdcSacId:
    "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  defaultOpenInvoiceId: 1003n,
} as const;

export interface TokenInfo {
  symbol: string;
  contractId: string;
  decimals: number;
  issuer?: string;
}

export const KNOWN_TOKENS: TokenInfo[] = [
  {
    symbol: "XLM",
    contractId: CONFIG.nativeXlmSacId,
    decimals: 7,
  },
  {
    symbol: "USDC",
    contractId: CONFIG.testnetUsdcSacId,
    decimals: 7,
    issuer: CONFIG.testnetUsdcIssuer,
  },
];

export function getTokenInfo(contractId: string): TokenInfo {
  const match = KNOWN_TOKENS.find((t) => t.contractId === contractId);
  if (match) return match;
  return { symbol: "TOKEN", contractId, decimals: 7 };
}

export function formatExpiry(
  expiresAt: number,
  nowSec = Math.floor(Date.now() / 1000)
): { text: string; expired: boolean } | null {
  if (!expiresAt || expiresAt <= 0) return null;
  const diff = expiresAt - nowSec;
  if (diff <= 0) return { text: "Expired", expired: true };
  if (diff < 3600) return { text: `Due in ${Math.max(1, Math.ceil(diff / 60))}m`, expired: false };
  if (diff < 86_400) return { text: `Due in ${Math.ceil(diff / 3600)}h`, expired: false };
  return { text: `Due in ${Math.ceil(diff / 86_400)}d`, expired: false };
}

export const EXPLORER_TX_URL = (hash: string) =>
  `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(hash)}`;

export const EXPLORER_CONTRACT_URL = (id: string) =>
  `https://stellar.expert/explorer/testnet/contract/${encodeURIComponent(id)}`;

export const EXPLORER_ACCOUNT_URL = (id: string) =>
  `https://stellar.expert/explorer/testnet/account/${encodeURIComponent(id)}`;

const STROOPS_PER_XLM = 10_000_000n;

export function stroopsToXlm(stroops: bigint | number | string): string {
  const val = typeof stroops === "bigint" ? stroops : BigInt(stroops);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const whole = abs / STROOPS_PER_XLM;
  const frac = abs % STROOPS_PER_XLM;
  const fracStr = frac.toString().padStart(7, "0").replace(/0+$/, "");
  const formattedWhole = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${formattedWhole}${fracStr ? `.${fracStr}` : ""}`;
}

export function xlmToStroops(xlmInput: string): bigint {
  const trimmed = xlmInput.trim();
  if (!trimmed || !/^\d+(\.\d{1,7})?$/.test(trimmed)) {
    throw new Error("Enter a valid amount (up to 7 decimal places).");
  }
  const [whole, frac = ""] = trimmed.split(".");
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(frac.padEnd(7, "0"));
}

export const formatTokenAmount = stroopsToXlm;
export const parseTokenAmount = xlmToStroops;

export function shortAddr(addr: string, head = 6, tail = 5): string {
  if (!addr || addr.length <= head + tail + 2) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function bpsToPercent(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

export function splitShareStroops(
  amount: bigint,
  splits: { bps: number }[]
): bigint[] {
  if (splits.length === 0 || amount <= 0n) return splits.map(() => 0n);
  let totalBps = 0;
  for (const s of splits) {
    if (!Number.isInteger(s.bps) || s.bps <= 0) {
      return splits.map(() => 0n);
    }
    totalBps += s.bps;
  }
  if (totalBps !== 10_000) return splits.map(() => 0n);

  const shares = new Array<bigint>(splits.length).fill(0n);
  let nonPrimarySum = 0n;
  for (let i = 1; i < splits.length; i++) {
    const share = (amount * BigInt(splits[i].bps)) / 10_000n;
    shares[i] = share;
    nonPrimarySum += share;
  }
  shares[0] = amount - nonPrimarySum;
  return shares;
}
