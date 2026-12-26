export function parseUrlRoles(raw: string | null): string[] | null {
  if (!raw) return null;
  const items = raw
    .split(",")
    .slice(0, 10)
    .map((r) => r.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 24));
  return items.some((r) => r.length > 0) ? items : null;
}

export function validateSplitDrafts(
  splits: { recipient: string; bps: number }[],
  selfContractId: string,
  isValidAddress: (addr: string) => boolean
): string | null {
  if (splits.length === 0) {
    return "Add at least one recipient.";
  }
  if (splits.length > 10) {
    return "Maximum of 10 recipients per invoice.";
  }

  let totalBps = 0;
  for (const s of splits) {
    if (!Number.isInteger(s.bps) || s.bps <= 0) {
      return "Every recipient split must be greater than 0%.";
    }
    const addr = s.recipient.trim();
    if (!isValidAddress(addr)) {
      return "Every recipient must be a valid G… wallet or C… contract ID.";
    }
    if (addr === selfContractId) {
      return "A splitter cannot route funds to itself.";
    }
    totalBps += s.bps;
  }

  if (totalBps !== 10_000) {
    const pct = totalBps / 100;
    const label = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
    return `Splits must total 100% (currently ${label}).`;
  }

  return null;
}
