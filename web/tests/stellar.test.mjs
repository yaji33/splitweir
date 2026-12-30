import test from "node:test";
import assert from "node:assert/strict";
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  encodeMuxedContractAddress,
  extractBaseAddress,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const DEMO_SPLITTER =
  "CDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4POG";
const SUB_SPLITTER =
  "CBMEEYQ7QUETUJPSJ4WZLCGWX5WUMUY422EIRTXDFXMGNX2IOGHVB2QL";
const NATIVE_XLM_SAC =
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const RPC_URL = "https://soroban-testnet.stellar.org";
const PASSPHRASE = "Test SDF Network ; September 2015";

const EXPECTED_W_1001 =
  "WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5HTJI";
const EXPECTED_W_1002 =
  "WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5KC2I";
const EXPECTED_W_1003 =
  "WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5OSLI";

async function simRead(server, method, args = []) {
  const dummy = new Account(Keypair.random().publicKey(), "0");
  const contract = new Contract(DEMO_SPLITTER);
  const tx = new TransactionBuilder(dummy, {
    fee: BASE_FEE,
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  assert.ok(!rpc.Api.isSimulationError(sim), `Simulation failed for ${method}`);
  return sim.result?.retval ? scValToNative(sim.result.retval) : undefined;
}

test("encodes and decodes v3 CAP-84 W... muxed contract addresses", () => {
  const w1001 = encodeMuxedContractAddress(DEMO_SPLITTER, "1001");
  const w1002 = encodeMuxedContractAddress(DEMO_SPLITTER, "1002");
  const w1003 = encodeMuxedContractAddress(DEMO_SPLITTER, "1003");

  assert.equal(w1001.length, 69);
  assert.equal(w1001, EXPECTED_W_1001);
  assert.equal(w1002, EXPECTED_W_1002);
  assert.equal(w1003, EXPECTED_W_1003);
  assert.equal(extractBaseAddress(w1001), DEMO_SPLITTER);
  assert.equal(extractBaseAddress(w1002), DEMO_SPLITTER);
  assert.equal(extractBaseAddress(w1003), DEMO_SPLITTER);
});

test("reads durable v3 Testnet invoice state, on-chain roles, and nested C... recipient", async () => {
  const server = new rpc.Server(RPC_URL);
  const owner = await simRead(server, "owner");
  assert.ok(String(owner).startsWith("G"));

  const ids = (await simRead(server, "list_invoice_ids")).map((v) => String(v));
  assert.ok(ids.includes("1001"), `Missing #1001 in ${JSON.stringify(ids)}`);
  assert.ok(ids.includes("1002"), `Missing #1002 in ${JSON.stringify(ids)}`);
  assert.ok(ids.includes("1003"), `Missing #1003 in ${JSON.stringify(ids)}`);

  const inv1001 = await simRead(server, "get_invoice", [nativeToScVal(1001n, { type: "u64" })]);
  const inv1002 = await simRead(server, "get_invoice", [nativeToScVal(1002n, { type: "u64" })]);
  const inv1003 = await simRead(server, "get_invoice", [nativeToScVal(1003n, { type: "u64" })]);

  const statusOf = (inv) => {
    const raw = Array.isArray(inv.status) ? inv.status[0] : inv.status;
    if (raw === 1 || raw === "Paid") return "Paid";
    if (raw === 2 || raw === "Cancelled") return "Cancelled";
    return "Open";
  };
  assert.equal(statusOf(inv1001), "Paid");
  assert.equal(statusOf(inv1002), "Paid");
  assert.equal(statusOf(inv1003), "Open");
  assert.equal(String(inv1003.splits[0].role), "Lead Studio");
  assert.equal(String(inv1003.splits[2].role), "Sub-Team Weir");
  assert.equal(String(inv1003.splits[2].recipient), SUB_SPLITTER);
});

test("queries Testnet RPC CAP-84 getEvents within 9,500-ledger window", async () => {
  const server = new rpc.Server(RPC_URL);
  const latest = await server.getLatestLedger();
  const startLedger = Math.max(1, latest.sequence - 9_500);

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

  assert.ok(Array.isArray(res.events));
  for (const ev of res.events) {
    const val = scValToNative(ev.value);
    if (val && typeof val === "object" && "to_muxed_id" in val) {
      assert.ok(/^\d+$/.test(String(val.to_muxed_id)));
      assert.ok(BigInt(val.amount) > 0n);
    }
  }
});
