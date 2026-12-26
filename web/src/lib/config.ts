export const CONFIG = {
  network: import.meta.env.VITE_STELLAR_NETWORK || "TESTNET",
  rpcUrl:
    import.meta.env.VITE_STELLAR_RPC_URL ||
    "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  networkPassphrase:
    import.meta.env.VITE_STELLAR_NETWORK_PASSPHRASE ||
    "Test SDF Network ; September 2015",
  factoryContractId:
    import.meta.env.VITE_FACTORY_CONTRACT_ID ||
    "CC4Y5BXAAZDYEJMECK3YBN5GRSTM3CFFXTU6S7OW2OG7C3UQ55UGDX6B",
  demoSplitterContractId:
    import.meta.env.VITE_DEMO_SPLITTER_CONTRACT_ID ||
    "CBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZE6LQ",
  nativeXlmSacId:
    import.meta.env.VITE_NATIVE_XLM_SAC_ID ||
    "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  defaultOpenInvoiceId: 1003n,
} as const;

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
    throw new Error("Enter a valid XLM amount (up to 7 decimal places).");
  }
  const [whole, frac = ""] = trimmed.split(".");
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(frac.padEnd(7, "0"));
}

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
