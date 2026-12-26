export function validateSplitDrafts(
  splits: { recipient: string; bps: number; role?: string }[],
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
    if (s.role && s.role.trim().length > 32) {
      return "Recipient role labels must be 32 characters or fewer.";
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
