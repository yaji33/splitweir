import { bpsToPercent, formatTokenAmount, getTokenInfo } from "./config.ts";
import type { InvoiceRecord, MuxedDepositEvent } from "./stellar";

export function sanitizeCsvCell(raw: string): string {
  const value = String(raw ?? "");
  const trimmedStart = value.replace(/^\s+/, "");
  const formulaPrefix = /^[=+\-@\t\r]/.test(value) || /^[=+\-@]/.test(trimmedStart);
  const safe = formulaPrefix ? `'${value}` : value;
  const escaped = safe.replace(/"/g, '""');
  return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
}

export function buildInvoicesCsv(
  splitterId: string,
  invoices: InvoiceRecord[],
  deposits: MuxedDepositEvent[]
): string {
  const header = [
    "splitter_contract",
    "invoice_id",
    "label",
    "status",
    "token",
    "configured_amount",
    "total_paid",
    "payment_count",
    "muxed_address",
    "splits",
    "latest_tx_hash",
    "latest_ledger",
  ];

  const rows = invoices.map((inv) => {
    const tokenSymbol = getTokenInfo(inv.token).symbol;
    const latestDeposit = deposits.find((ev) => ev.muxedId === String(inv.id));
    const splitsSummary = inv.splits
      .map((s) => `${s.recipient}:${bpsToPercent(s.bps)}`)
      .join("|");

    return [
      splitterId,
      String(inv.id),
      inv.memoLabel,
      inv.status,
      tokenSymbol,
      inv.amount > 0n ? formatTokenAmount(inv.amount) : "OPEN",
      formatTokenAmount(inv.totalPaid),
      String(inv.paymentCount),
      inv.muxedAddress,
      splitsSummary,
      latestDeposit?.txHash ?? "",
      latestDeposit ? String(latestDeposit.ledger) : "",
    ]
      .map(sanitizeCsvCell)
      .join(",");
  });

  return [header.join(","), ...rows].join("\r\n");
}

export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
