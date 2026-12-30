export interface AttributedAmount {
  invoiceId: string;
  tokenId: string;
  amountStroops: bigint;
}

export type PendingDeposits = Record<string, bigint>;

interface SettleableInvoice {
  id: bigint;
  token: string;
  amount: bigint;
  status: string;
}

const pendingKey = (invoiceId: string, tokenId: string) => `${invoiceId}:${tokenId}`;

// Flow A emits both a tagged transfer and a payment, so it nets to zero; only raw deposits remain.
export function computePendingDeposits(
  transfers: AttributedAmount[],
  payments: AttributedAmount[]
): PendingDeposits {
  const pending: PendingDeposits = {};
  for (const t of transfers) {
    const key = pendingKey(t.invoiceId, t.tokenId);
    pending[key] = (pending[key] ?? 0n) + t.amountStroops;
  }
  for (const p of payments) {
    const key = pendingKey(p.invoiceId, p.tokenId);
    if (key in pending) pending[key] -= p.amountStroops;
  }
  return Object.fromEntries(Object.entries(pending).filter(([, amount]) => amount > 0n));
}

export function settleableAmount(
  invoice: SettleableInvoice,
  pending: PendingDeposits,
  heldStroops: bigint
): bigint {
  if (invoice.status !== "Open") return 0n;
  const attributed = pending[pendingKey(String(invoice.id), invoice.token)] ?? 0n;
  const available = attributed < heldStroops ? attributed : heldStroops;
  if (invoice.amount === 0n) return available;
  return available >= invoice.amount ? invoice.amount : 0n;
}
