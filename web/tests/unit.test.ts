import test from "node:test";
import assert from "node:assert/strict";
import {
  formatTokenAmount,
  parseTokenAmount,
  splitShareStroops,
} from "../src/lib/config.ts";
import { buildInvoicesCsv, sanitizeCsvCell } from "../src/lib/export.ts";
import { parseUrlRoles, validateSplitDrafts } from "../src/lib/validation.ts";

const G_A = "GB3XVW4M53P5N7K7B4Z6F7T6Z7M4K3H2G4F5D6S7A8Q9W0E1R2T3Y4U5";
const G_B = "GAYMQW4M53P5N7K7B4Z6F7T6Z7M4K3H2G4F5D6S7A8Q9W0E1R2T3Y4U5";
const C_SUB = "CAADCVYZZEHMH42CK6XFB4C3XUV32CS7DUCZDUTHKR4TFRE7P7BKVZZC";
const C_SELF = "CBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZE6LQ";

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
        splits: [{ recipient: G_A, bps: 10_000 }],
        memoLabel: "=SUM(A1:A2)",
        status: "Open",
        totalPaid: 0n,
        paymentCount: 0,
        createdAt: 0,
        muxedAddress: "WBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZEAAAAAAAAAAD5FNLG",
      },
    ],
    []
  );
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});

test("validateSplitDrafts rejects invalid drafts and accepts mixed G/C recipients", () => {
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
  assert.ok(validateSplitDrafts([{ recipient: G_A, bps: 9_999 }], C_SELF, isValidTestAddr));
  assert.ok(validateSplitDrafts([{ recipient: C_SELF, bps: 10_000 }], C_SELF, isValidTestAddr));
  assert.ok(validateSplitDrafts([{ recipient: "BAD", bps: 10_000 }], C_SELF, isValidTestAddr));

  assert.equal(
    validateSplitDrafts(
      [
        { recipient: G_A, bps: 7_000 },
        { recipient: C_SUB, bps: 3_000 },
      ],
      C_SELF,
      isValidTestAddr
    ),
    null
  );
});

test("parseUrlRoles strips control chars, truncates, and caps length", () => {
  assert.equal(parseUrlRoles(null), null);
  assert.equal(parseUrlRoles(" , , "), null);
  const parsed = parseUrlRoles(
    "Studio\x00\x07,Tax\x1fVault," + "A".repeat(40) + ",r4,r5,r6,r7,r8,r9,r10,r11"
  );
  assert.equal(parsed?.length, 10);
  assert.equal(parsed?.[0], "Studio");
  assert.equal(parsed?.[1], "TaxVault");
  assert.equal(parsed?.[2].length, 24);
});
