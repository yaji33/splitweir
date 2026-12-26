import test from "node:test";
import assert from "node:assert/strict";
import {
  Address,
  encodeMuxedContractAddress,
  extractBaseAddress,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const DEMO_SPLITTER =
  "CBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZE6LQ";
const NATIVE_XLM_SAC =
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const RPC_URL = "https://soroban-testnet.stellar.org";

const EXPECTED_W_1001 =
  "WBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZEAAAAAAAAAAD5FNLG";
const EXPECTED_W_1002 =
  "WBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZEAAAAAAAAAAD5I4YG";

test("encodes and decodes CAP-84 W... muxed contract addresses", () => {
  const w1001 = encodeMuxedContractAddress(DEMO_SPLITTER, "1001");
  const w1002 = encodeMuxedContractAddress(DEMO_SPLITTER, "1002");

  assert.equal(w1001.length, 69);
  assert.equal(w1001, EXPECTED_W_1001);
  assert.equal(w1002, EXPECTED_W_1002);
  assert.equal(extractBaseAddress(w1001), DEMO_SPLITTER);
  assert.equal(extractBaseAddress(w1002), DEMO_SPLITTER);
});

test("reads live Testnet CAP-84 to_muxed_id events for demo splitter", async () => {
  const server = new rpc.Server(RPC_URL);
  const latest = await server.getLatestLedger();
  const startLedger = Math.max(1, latest.sequence - 10000);

  const res = await server.getEvents({
    startLedger,
    filters: [
      {
        type: "contract",
        contractIds: [NATIVE_XLM_SAC],
        topics: [
          [
            xdr.ScVal.scvSymbol("transfer").toXDR("base64"),
            "*",
            new Address(DEMO_SPLITTER).toScVal().toXDR("base64"),
            "*",
          ],
        ],
      },
    ],
    limit: 50,
  });

  const muxedIds = [];
  for (const ev of res.events) {
    const val = scValToNative(ev.value);
    if (val && typeof val === "object" && "to_muxed_id" in val) {
      muxedIds.push(String(val.to_muxed_id));
    }
  }

  assert.ok(
    muxedIds.includes("1001") && muxedIds.includes("1002"),
    `Expected to_muxed_id 1001 & 1002 in live Testnet events (got: ${JSON.stringify(muxedIds)}, startLedger=${startLedger}, latest=${latest.sequence})`
  );
});
