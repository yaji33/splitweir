import test from "node:test";
import assert from "node:assert/strict";
import {
  formatExpiry,
  formatTokenAmount,
  parseTokenAmount,
  splitShareStroops,
} from "../src/lib/config.ts";
import { formatError } from "../src/lib/errors.ts";
import { buildInvoicesCsv, sanitizeCsvCell } from "../src/lib/export.ts";
import { computePayoutFlow } from "../src/lib/flow.ts";
import { computePendingDeposits, settleableAmount } from "../src/lib/reconcile.ts";
import { validateSplitDrafts } from "../src/lib/validation.ts";

const G_A = "GB3XVW4M53P5N7K7B4Z6F7T6Z7M4K3H2G4F5D6S7A8Q9W0E1R2T3Y4U5";
const G_B = "GAYMQW4M53P5N7K7B4Z6F7T6Z7M4K3H2G4F5D6S7A8Q9W0E1R2T3Y4U5";
const C_SUB = "CDZSYPXVSSNNRMXEKCPLM3KIO3W7DJY6SFOO2TPF27YK3G54E4MYZLEX";
const C_SELF = "CA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQPFE";

const isValidTestAddr = (a) =>
  (a.startsWith("G") || a.startsWith("C")) && a.length === 56;

test("splitShareStroops rejects invalid totals and preserves exact conservation", () => {
  assert.deepEqual(splitShareStroops(1_000n, [{ bps: 5000 }, { bps: 8000 }]), [0n, 0n]);
  assert.deepEqual(splitShareStroops(1_000n, [{ bps: 5000 }, { bps: 4000 }]), [0n, 0n]);
  assert.deepEqual(splitShareStroops(1_000n, [{ bps: 10000 }, { bps: 0 }]), [0n, 0n]);
  assert.deepEqual(splitShareStroops(1_000n, [{ bps: -500 }, { bps: 10500 }]), [0n, 0n]);
  assert.deepEqual(splitShareStroops(1_000n, [{ bps: Number.NaN }]), [0n]);

  assert.deepEqual(
    splitShareStroops(1n, [{ bps: 3334 }, { bps: 3333 }, { bps: 3333 }]),
    [1n, 0n, 0n]
  );

  const big = 100_000_000_000_001n;
  const bigShares = splitShareStroops(big, [{ bps: 3334 }, { bps: 3333 }, { bps: 3333 }]);
  assert.equal(bigShares.reduce((a, b) => a + b, 0n), big);
  assert.ok(bigShares.every((s) => s >= 0n));
});

test("parseTokenAmount and formatTokenAmount handle edge cases strictly", () => {
  assert.equal(parseTokenAmount("0.0000001"), 1n);
  assert.equal(parseTokenAmount("10"), 100_000_000n);
  assert.equal(parseTokenAmount("1234.5678901"), 12_345_678_901n);

  for (const bad of ["", "   ", "-1", "1.12345678", "1e5", "NaN", "10.", ".5"]) {
    assert.throws(() => parseTokenAmount(bad), `Expected rejection for ${JSON.stringify(bad)}`);
  }

  assert.equal(formatTokenAmount(0n), "0");
  assert.equal(formatTokenAmount(-500_000n), "-0.05");
  assert.equal(formatTokenAmount(10_000_000n), "1");
});

test("formatError never exposes [object Object] and keeps readable messages", () => {
  assert.equal(formatError(new Error("Timed out")), "Timed out");
  assert.equal(formatError("Rejected"), "Rejected");
  assert.equal(formatError({ code: -32603, message: "internal error" }), "internal error");
  assert.equal(
    formatError({ jsonrpc: "2.0", id: 1, error: { code: -32600, message: "invalid request" } }),
    "invalid request"
  );
  assert.equal(formatError({ code: -32603 }), "Request failed (code -32603).");
  assert.equal(formatError(new Error("", { cause: { message: "socket closed" } })), "socket closed");

  const circular: Record<string, unknown> = {};
  circular.error = circular;
  for (const opaque of [{}, circular, { id: 1n }, new Error(String({})), null, undefined, "  "]) {
    assert.equal(formatError(opaque, "Fallback"), "Fallback");
  }
  assert.equal(formatError("x".repeat(1_000)).length, 300);
});

test("pending deposits settle only against the invoice named by to_muxed_id", () => {
  const XLM = "XLM";
  const at = (invoiceId: string, amountStroops: bigint, tokenId = XLM) => ({
    invoiceId,
    tokenId,
    amountStroops,
  });
  const open = (id: bigint, amount: bigint) => ({ id, token: XLM, amount, status: "Open" });

  const pending = computePendingDeposits(
    [at("1", 100n), at("2", 500n), at("3", 70n), at("3", 30n), at("4", 40n), at("2", 9n, "USDC")],
    [at("1", 100n), at("3", 70n), at("9", 5n)]
  );
  const held = 570n;

  assert.equal(settleableAmount(open(1n, 0n), pending, held), 0n);
  assert.equal(settleableAmount(open(2n, 0n), pending, held), 500n);
  assert.equal(settleableAmount(open(2n, 500n), pending, held), 500n);
  assert.equal(settleableAmount(open(3n, 0n), pending, held), 30n);
  assert.equal(settleableAmount(open(4n, 50n), pending, held), 0n);
  assert.equal(settleableAmount(open(5n, 0n), pending, held), 0n);
  assert.equal(settleableAmount(open(2n, 0n), pending, 200n), 200n);
  assert.equal(settleableAmount({ ...open(2n, 500n), status: "Paid" }, pending, held), 0n);
});

test("formatExpiry handles no-expiry, active, and expired timestamps", () => {
  assert.equal(formatExpiry(0, 1_000), null);
  assert.deepEqual(formatExpiry(1_000, 1_000), { text: "Expired", expired: true });
  assert.deepEqual(formatExpiry(900, 1_000), { text: "Expired", expired: true });
  assert.deepEqual(formatExpiry(2_800, 1_000), { text: "Due in 30m", expired: false });
  assert.deepEqual(formatExpiry(8_200, 1_000), { text: "Due in 2h", expired: false });
  assert.deepEqual(formatExpiry(173_800, 1_000), { text: "Due in 2d", expired: false });
});

test("sanitizeCsvCell and buildInvoicesCsv neutralize formula injection", () => {
  assert.equal(
    sanitizeCsvCell('=HYPERLINK("http://evil","x")'),
    `"'=HYPERLINK(""http://evil"",""x"")"`
  );
  assert.equal(sanitizeCsvCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(sanitizeCsvCell("-2+3"), "'-2+3");
  assert.equal(sanitizeCsvCell("@SUM(1+1)"), "'@SUM(1+1)");
  assert.equal(sanitizeCsvCell("\t=1+1"), "'\t=1+1");
  assert.equal(sanitizeCsvCell("\r=1+1"), `"'\r=1+1"`);
  assert.equal(sanitizeCsvCell("   =1+1"), "'   =1+1");
  assert.equal(sanitizeCsvCell("a,b"), '"a,b"');
  assert.equal(sanitizeCsvCell('he said "hi"'), '"he said ""hi"""');

  const csv = buildInvoicesCsv(
    C_SELF,
    [
      {
        id: 1n,
        token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
        amount: 10_000_000n,
        splits: [{ recipient: G_A, bps: 10_000, role: "Studio" }],
        memoLabel: "=SUM(A1:A2)",
        status: "Open",
        totalPaid: 0n,
        paymentCount: 0,
        createdAt: 0,
        expiresAt: 0,
        muxedAddress: "WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5GMS4",
      },
    ],
    []
  );
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});

test("validateSplitDrafts rejects invalid drafts, overlong roles, and accepts mixed G/C recipients", () => {
  assert.ok(validateSplitDrafts([], C_SELF, isValidTestAddr));
  const eleven = Array.from({ length: 11 }, () => ({ recipient: G_A, bps: 909 }));
  assert.ok(validateSplitDrafts(eleven, C_SELF, isValidTestAddr));
  assert.ok(
    validateSplitDrafts(
      [
        { recipient: G_A, bps: 10_000 },
        { recipient: G_B, bps: 0 },
      ],
      C_SELF,
      isValidTestAddr
    )
  );
  assert.ok(
    validateSplitDrafts(
      [{ recipient: G_A, bps: 10_000, role: "A".repeat(33) }],
      C_SELF,
      isValidTestAddr
    )
  );
  assert.ok(validateSplitDrafts([{ recipient: G_A, bps: 9_999 }], C_SELF, isValidTestAddr));
  assert.ok(validateSplitDrafts([{ recipient: C_SELF, bps: 10_000 }], C_SELF, isValidTestAddr));
  assert.ok(validateSplitDrafts([{ recipient: "BAD", bps: 10_000 }], C_SELF, isValidTestAddr));

  assert.equal(
    validateSplitDrafts(
      [
        { recipient: G_A, bps: 7_000, role: "Lead Studio" },
        { recipient: C_SUB, bps: 3_000, role: "Sub-Team Weir" },
      ],
      C_SELF,
      isValidTestAddr
    ),
    null
  );
});

test("computePayoutFlow aggregates cumulative recipient shares with exact conservation and crossing-free order", () => {
  const G_C = "GBHICW4M53P5N7K7B4Z6F7T6Z7M4K3H2G4F5D6S7A8Q9W0E1R2T3Y4U5";
  const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
  const flow = computePayoutFlow([
    {
      id: 1003n,
      token: XLM,
      amount: 0n,
      splits: [
        { recipient: G_A, bps: 7_000, role: "Lead Studio" },
        { recipient: G_B, bps: 2_000, role: "Tax Reserve" },
        { recipient: C_SUB, bps: 1_000, role: "Sub-Team Weir" },
      ],
      memoLabel: "Open Studio Retainer",
      status: "Open",
      totalPaid: 100_000_000n,
      paymentCount: 1,
      createdAt: 0,
      expiresAt: 0,
      muxedAddress: "W1003",
    },
    {
      id: 1002n,
      token: XLM,
      amount: 50_000_000n,
      splits: [
        { recipient: G_A, bps: 8_000, role: "Lead Studio" },
        { recipient: G_B, bps: 2_000, role: "Tax Reserve" },
      ],
      memoLabel: "Permissionless Flow B",
      status: "Paid",
      totalPaid: 50_000_000n,
      paymentCount: 1,
      createdAt: 0,
      expiresAt: 0,
      muxedAddress: "W1002",
    },
    {
      id: 1001n,
      token: XLM,
      amount: 100_000_000n,
      splits: [
        { recipient: G_A, bps: 7_000, role: "Lead Studio" },
        { recipient: G_B, bps: 2_000, role: "Tax Reserve" },
        { recipient: G_C, bps: 1_000, role: "Collaborator" },
      ],
      memoLabel: "Design Sprint 1001",
      status: "Paid",
      totalPaid: 100_000_000n,
      paymentCount: 1,
      createdAt: 0,
      expiresAt: 0,
      muxedAddress: "W1001",
    },
    {
      id: 1004n,
      token: XLM,
      amount: 25_000_000n,
      splits: [{ recipient: G_A, bps: 10_000, role: "Lead Studio" }],
      memoLabel: "Unpaid Draft",
      status: "Open",
      totalPaid: 0n,
      paymentCount: 0,
      createdAt: 0,
      expiresAt: 0,
      muxedAddress: "W1004",
    },
  ]);

  assert.equal(flow.tokenId, XLM);
  assert.equal(flow.totalVolume, 250_000_000n);
  assert.deepEqual(
    flow.sources.map((s) => s.id),
    [1003n, 1002n, 1001n]
  );
  assert.deepEqual(
    flow.recipients.map((r) => [r.address, r.totalStroops, r.sharePct, r.invoiceCount]),
    [
      [G_A, 180_000_000n, 72, 3],
      [G_B, 50_000_000n, 20, 3],
      [C_SUB, 10_000_000n, 4, 1],
      [G_C, 10_000_000n, 4, 1],
    ]
  );
  assert.equal(
    flow.links.reduce((acc, l) => acc + l.stroops, 0n),
    flow.totalVolume
  );
});
