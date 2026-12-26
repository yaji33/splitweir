import { splitShareStroops } from "./config.ts";
import type { InvoiceRecord } from "./stellar";

export interface FlowSourceNode {
  id: bigint;
  label: string;
  totalPaid: bigint;
  status: InvoiceRecord["status"];
}

export interface FlowRecipientNode {
  address: string;
  role: string;
  isContract: boolean;
  totalStroops: bigint;
  sharePct: number;
  invoiceCount: number;
}

export interface FlowLink {
  invoiceId: bigint;
  recipient: string;
  stroops: bigint;
  bps: number;
}

export interface PayoutFlowData {
  tokenId: string | null;
  availableTokenIds: string[];
  totalVolume: bigint;
  sources: FlowSourceNode[];
  recipients: FlowRecipientNode[];
  links: FlowLink[];
}

const MAX_SOURCES = 6;

export function computePayoutFlow(
  invoices: InvoiceRecord[],
  preferredTokenId?: string
): PayoutFlowData {
  const funded = invoices.filter((inv) => inv.totalPaid > 0n);
  if (funded.length === 0) {
    return {
      tokenId: null,
      availableTokenIds: [],
      totalVolume: 0n,
      sources: [],
      recipients: [],
      links: [],
    };
  }

  const volumeByToken = new Map<string, bigint>();
  for (const inv of funded) {
    volumeByToken.set(inv.token, (volumeByToken.get(inv.token) ?? 0n) + inv.totalPaid);
  }

  const availableTokenIds = Array.from(volumeByToken.entries())
    .sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0))
    .map(([token]) => token);

  const tokenId =
    preferredTokenId && availableTokenIds.includes(preferredTokenId)
      ? preferredTokenId
      : availableTokenIds[0];

  const scoped = funded.filter((inv) => inv.token === tokenId);
  const ordered =
    scoped.length > MAX_SOURCES
      ? [...scoped]
          .sort((a, b) =>
            b.totalPaid > a.totalPaid
              ? 1
              : b.totalPaid < a.totalPaid
              ? -1
              : b.id > a.id
              ? 1
              : b.id < a.id
              ? -1
              : 0
          )
          .slice(0, MAX_SOURCES)
      : [...scoped].sort((a, b) => (b.id > a.id ? 1 : b.id < a.id ? -1 : 0));

  const sources: FlowSourceNode[] = ordered.map((inv) => ({
    id: inv.id,
    label: inv.memoLabel,
    totalPaid: inv.totalPaid,
    status: inv.status,
  }));

  const recipientAcc = new Map<
    string,
    {
      address: string;
      role: string;
      isContract: boolean;
      totalStroops: bigint;
      firstSrcIdx: number;
      invoiceIds: Set<string>;
    }
  >();
  const linkAcc = new Map<string, FlowLink>();

  let totalVolume = 0n;

  ordered.forEach((inv, srcIdx) => {
    totalVolume += inv.totalPaid;
    const shares = splitShareStroops(inv.totalPaid, inv.splits);
    inv.splits.forEach((s, i) => {
      const share = shares[i] ?? 0n;
      if (share <= 0n) return;

      const existingRec = recipientAcc.get(s.recipient);
      const roleTrimmed = s.role?.trim() ?? "";
      if (existingRec) {
        existingRec.totalStroops += share;
        if (!existingRec.role && roleTrimmed) existingRec.role = roleTrimmed;
        existingRec.invoiceIds.add(String(inv.id));
      } else {
        recipientAcc.set(s.recipient, {
          address: s.recipient,
          role: roleTrimmed,
          isContract: s.recipient.startsWith("C"),
          totalStroops: share,
          firstSrcIdx: srcIdx,
          invoiceIds: new Set([String(inv.id)]),
        });
      }

      const linkKey = `${String(inv.id)}:${s.recipient}`;
      const existingLink = linkAcc.get(linkKey);
      if (existingLink) {
        existingLink.stroops += share;
        existingLink.bps += s.bps;
      } else {
        linkAcc.set(linkKey, {
          invoiceId: inv.id,
          recipient: s.recipient,
          stroops: share,
          bps: s.bps,
        });
      }
    });
  });

  const recipients: FlowRecipientNode[] = Array.from(recipientAcc.values())
    .sort((a, b) => {
      if (b.totalStroops !== a.totalStroops) {
        return b.totalStroops > a.totalStroops ? 1 : -1;
      }
      return a.firstSrcIdx - b.firstSrcIdx;
    })
    .map((r) => ({
      address: r.address,
      role: r.role,
      isContract: r.isContract,
      totalStroops: r.totalStroops,
      sharePct: totalVolume > 0n ? Number((r.totalStroops * 10_000n) / totalVolume) / 100 : 0,
      invoiceCount: r.invoiceIds.size,
    }));

  return {
    tokenId,
    availableTokenIds,
    totalVolume,
    sources,
    recipients,
    links: Array.from(linkAcc.values()),
  };
}
