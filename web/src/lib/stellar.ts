import {
  Account,
  Address,
  Asset,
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
import { CONFIG } from "./config";
import { type AttributedAmount, type PendingDeposits, computePendingDeposits } from "./reconcile";

export type InvoiceStatusName = "Open" | "Paid" | "Cancelled";

export interface SplitRule {
  recipient: string;
  bps: number;
  role?: string;
}

export interface InvoiceRecord {
  id: bigint;
  token: string;
  amount: bigint;
  splits: SplitRule[];
  memoLabel: string;
  status: InvoiceStatusName;
  totalPaid: bigint;
  paymentCount: number;
  createdAt: number;
  expiresAt: number;
  muxedAddress: string;
}

export interface WalletSigner {
  publicKey: string;
  signXdr: (xdr: string, networkPassphrase: string) => Promise<string>;
}

export function keypairSigner(kp: Keypair): WalletSigner {
  return {
    publicKey: kp.publicKey(),
    signXdr: async (txXdr: string, networkPassphrase: string) => {
      const tx = TransactionBuilder.fromXDR(txXdr, networkPassphrase);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
}

export interface SplitterState {
  contractId: string;
  owner: string;
  balanceStroops: bigint;
  tokenBalances: Record<string, bigint>;
  invoices: InvoiceRecord[];
}

export interface MuxedDepositEvent {
  id: string;
  tokenId: string;
  txHash: string;
  ledger: number;
  createdAt: string;
  from: string;
  to: string;
  amountStroops: bigint;
  muxedId: string;
  muxedAddress: string;
}

export interface DepositActivity {
  deposits: MuxedDepositEvent[];
  pending: PendingDeposits;
}

export interface CreateInvoiceInput {
  invoiceId: bigint;
  token: string;
  amountStroops: bigint;
  splits: SplitRule[];
  memoLabel: string;
  expiresAt: number;
}

export interface PaymentResult {
  txHash: string;
  muxedAddress: string;
  ledger: number;
}

const server = new rpc.Server(CONFIG.rpcUrl);

export function encodeInvoiceAddress(
  splitterId: string,
  invoiceId: string | bigint | number
): string {
  return encodeMuxedContractAddress(splitterId, String(invoiceId));
}

export function decodeBaseContract(addr: string): string {
  return extractBaseAddress(addr);
}

export function isValidPublicKey(addr: string): boolean {
  try {
    const a = new Address(addr.trim());
    return a.toString() === addr.trim() && addr.trim().startsWith("G");
  } catch {
    return false;
  }
}

export function isValidContractId(addr: string): boolean {
  try {
    const a = new Address(addr.trim());
    return a.toString() === addr.trim() && addr.trim().startsWith("C");
  } catch {
    return false;
  }
}

export function isValidStellarAddress(addr: string): boolean {
  const trimmed = addr.trim();
  if (!trimmed.startsWith("G") && !trimmed.startsWith("C")) return false;
  try {
    const a = new Address(trimmed);
    return a.toString() === trimmed;
  } catch {
    return false;
  }
}

export async function fundWithFriendbot(publicKey: string): Promise<void> {
  const res = await fetch(
    `${CONFIG.friendbotUrl}/?addr=${encodeURIComponent(publicKey)}`
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (text.includes("createAccountAlreadyExist")) return;
    throw new Error(`Friendbot funding failed (HTTP ${res.status}).`);
  }
}

export async function fetchAccountXlmBalance(publicKey: string): Promise<string> {
  try {
    const res = await fetch(
      `${CONFIG.horizonUrl}/accounts/${encodeURIComponent(publicKey)}`
    );
    if (res.status === 404) return "Unfunded";
    if (!res.ok) return "Unavailable";
    const data = (await res.json()) as {
      balances?: { asset_type: string; balance: string }[];
    };
    const native = data.balances?.find((b) => b.asset_type === "native");
    if (!native) return "0";
    const num = Number(native.balance);
    return Number.isFinite(num)
      ? num.toLocaleString("en-US", { maximumFractionDigits: 2 })
      : native.balance;
  } catch {
    return "Unavailable";
  }
}

async function simulateReadOnly(
  contractId: string,
  method: string,
  args: xdr.ScVal[]
): Promise<unknown> {
  const dummyAccount = new Account(Keypair.random().publicKey(), "0");
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(dummyAccount, {
    fee: BASE_FEE,
    networkPassphrase: CONFIG.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(sim.error || `Simulation failed for ${method}`);
  }
  const retval = sim.result?.retval;
  return retval ? scValToNative(retval) : undefined;
}

function parseStatus(raw: unknown): InvoiceStatusName {
  if (raw === 1 || raw === "Paid" || (Array.isArray(raw) && raw[0] === "Paid")) {
    return "Paid";
  }
  if (
    raw === 2 ||
    raw === "Cancelled" ||
    (Array.isArray(raw) && raw[0] === "Cancelled")
  ) {
    return "Cancelled";
  }
  return "Open";
}

function parseInvoice(splitterId: string, raw: Record<string, unknown>): InvoiceRecord {
  const id = BigInt(raw.id as string | number | bigint);
  const rawSplits = Array.isArray(raw.splits) ? raw.splits : [];
  const splits: SplitRule[] = rawSplits.map((s) => {
    const row = s as Record<string, unknown>;
    return {
      recipient: String(row.recipient),
      bps: Number(row.bps),
      role: typeof row.role === "string" ? row.role : "",
    };
  });

  return {
    id,
    token: String(raw.token),
    amount: BigInt(raw.amount as string | number | bigint),
    splits,
    memoLabel: String(raw.memo_label ?? ""),
    status: parseStatus(raw.status),
    totalPaid: BigInt(raw.total_paid as string | number | bigint),
    paymentCount: Number(raw.payment_count ?? 0),
    createdAt: Number(raw.created_at ?? 0),
    expiresAt: Number(raw.expires_at ?? 0),
    muxedAddress: encodeInvoiceAddress(splitterId, id),
  };
}

export async function fetchTokenBalance(
  tokenId: string,
  accountOrContractId: string
): Promise<bigint | null> {
  try {
    const raw = await simulateReadOnly(tokenId, "balance", [
      new Address(accountOrContractId).toScVal(),
    ]);
    return BigInt((raw as string | number | bigint) ?? 0);
  } catch {
    return null;
  }
}

export async function fetchRecipientBalances(
  tokenId: string,
  recipients: string[]
): Promise<Record<string, bigint | null>> {
  const unique = Array.from(
    new Set(recipients.filter((r) => r.startsWith("G") || r.startsWith("C")))
  );
  const entries = await Promise.all(
    unique.map(async (addr) => [addr, await fetchTokenBalance(tokenId, addr)] as const)
  );
  return Object.fromEntries(entries);
}

export async function fetchContractNativeBalance(
  contractId: string
): Promise<bigint> {
  const bal = await fetchTokenBalance(CONFIG.nativeXlmSacId, contractId);
  return bal ?? 0n;
}

export async function fetchContractTokenBalances(
  contractId: string,
  tokenIds: string[]
): Promise<Record<string, bigint>> {
  const unique = Array.from(new Set(tokenIds));
  const entries = await Promise.all(
    unique.map(async (id) => [id, (await fetchTokenBalance(id, contractId)) ?? 0n] as const)
  );
  return Object.fromEntries(entries);
}

export async function fetchSplitterState(
  splitterId: string
): Promise<SplitterState> {
  const [ownerRaw, idsRaw] = await Promise.all([
    simulateReadOnly(splitterId, "owner", []),
    simulateReadOnly(splitterId, "list_invoice_ids", []),
  ]);

  const ids = Array.isArray(idsRaw)
    ? idsRaw.map((v) => BigInt(v as string | number | bigint))
    : [];

  const invoices: InvoiceRecord[] = [];
  for (const id of ids) {
    try {
      const invRaw = (await simulateReadOnly(splitterId, "get_invoice", [
        nativeToScVal(id, { type: "u64" }),
      ])) as Record<string, unknown>;
      invoices.push(parseInvoice(splitterId, invRaw));
    } catch {
    }
  }

  invoices.sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));

  const tokenIds = [CONFIG.nativeXlmSacId, ...invoices.map((i) => i.token)];
  const tokenBalances = await fetchContractTokenBalances(splitterId, tokenIds);

  return {
    contractId: splitterId,
    owner: String(ownerRaw),
    balanceStroops: tokenBalances[CONFIG.nativeXlmSacId] ?? 0n,
    tokenBalances,
    invoices,
  };
}

async function submitAndWait(
  signer: WalletSigner,
  buildTx: (account: Awaited<ReturnType<rpc.Server["getAccount"]>>) => TransactionBuilder
): Promise<{
  txHash: string;
  ledger: number;
  returnValue: xdr.ScVal | undefined;
}> {
  const account = await server.getAccount(signer.publicKey);
  const built = buildTx(account).setTimeout(60).build();
  const prepared = await server.prepareTransaction(built);
  const signedXdr = await signer.signXdr(prepared.toXDR(), CONFIG.networkPassphrase);
  const signedTx = TransactionBuilder.fromXDR(signedXdr, CONFIG.networkPassphrase);

  const sendRes = await server.sendTransaction(signedTx);
  if (sendRes.status === "ERROR") {
    throw new Error(
      `Transaction rejected on submission: ${JSON.stringify(sendRes.errorResult ?? "unknown error")}`
    );
  }

  const deadline = Date.now() + 35_000;
  let lastStatus: string = sendRes.status;

  while (Date.now() < deadline) {
    const txRes = await server.getTransaction(sendRes.hash);
    if (txRes.status === "SUCCESS") {
      return {
        txHash: sendRes.hash,
        ledger: txRes.ledger,
        returnValue: txRes.returnValue,
      };
    }
    if (txRes.status === "FAILED") {
      throw new Error(`Transaction failed on Testnet (${sendRes.hash}).`);
    }
    lastStatus = txRes.status;
    await new Promise((r) => setTimeout(r, 1_500));
  }

  throw new Error(
    `Timed out waiting for confirmation (last status: ${lastStatus}, hash: ${sendRes.hash}).`
  );
}

function encodeSplitsScVal(splits: SplitRule[]): xdr.ScVal {
  // Soroban ScMap struct keys must be sorted alphabetically: bps, recipient, role.
  return xdr.ScVal.scvVec(
    splits.map((s) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("bps"),
          val: nativeToScVal(s.bps, { type: "u32" }),
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("recipient"),
          val: new Address(s.recipient.trim()).toScVal(),
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("role"),
          val: nativeToScVal((s.role ?? "").trim().slice(0, 32), {
            type: "string",
          }),
        }),
      ])
    )
  );
}

export async function deployMerchantSplitter(
  ownerSigner: WalletSigner
): Promise<{ contractId: string; txHash: string }> {
  const salt = new Uint8Array(32);
  crypto.getRandomValues(salt);
  const factory = new Contract(CONFIG.factoryContractId);

  const res = await submitAndWait(ownerSigner, (account) =>
    new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: CONFIG.networkPassphrase,
    }).addOperation(
      factory.call(
        "deploy_merchant",
        new Address(ownerSigner.publicKey).toScVal(),
        xdr.ScVal.scvBytes(salt)
      )
    )
  );

  if (!res.returnValue) {
    throw new Error("Factory returned no deployed contract address.");
  }
  const contractId = String(scValToNative(res.returnValue));
  return { contractId, txHash: res.txHash };
}

export async function createInvoice(
  ownerSigner: WalletSigner,
  splitterId: string,
  input: CreateInvoiceInput
): Promise<{ txHash: string; muxedAddress: string }> {
  const splitter = new Contract(splitterId);

  const res = await submitAndWait(ownerSigner, (account) =>
    new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: CONFIG.networkPassphrase,
    }).addOperation(
      splitter.call(
        "create_invoice",
        nativeToScVal(input.invoiceId, { type: "u64" }),
        new Address(input.token).toScVal(),
        nativeToScVal(input.amountStroops, { type: "i128" }),
        encodeSplitsScVal(input.splits),
        nativeToScVal(
          (input.memoLabel.trim() || `Invoice #${input.invoiceId}`).slice(0, 64),
          { type: "string" }
        ),
        nativeToScVal(input.expiresAt, { type: "u64" })
      )
    )
  );

  return {
    txHash: res.txHash,
    muxedAddress: encodeInvoiceAddress(splitterId, input.invoiceId),
  };
}

export async function cancelInvoice(
  ownerSigner: WalletSigner,
  splitterId: string,
  invoiceId: bigint
): Promise<{ txHash: string }> {
  const splitter = new Contract(splitterId);
  const res = await submitAndWait(ownerSigner, (account) =>
    new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: CONFIG.networkPassphrase,
    }).addOperation(
      splitter.call("cancel_invoice", nativeToScVal(invoiceId, { type: "u64" }))
    )
  );
  return { txHash: res.txHash };
}

export async function payInvoiceFlowA(
  payerSigner: WalletSigner,
  splitterId: string,
  invoiceId: bigint,
  tokenId: string,
  amountStroops: bigint
): Promise<PaymentResult> {
  const muxedAddress = encodeInvoiceAddress(splitterId, invoiceId);
  const splitter = new Contract(splitterId);

  const res = await submitAndWait(payerSigner, (account) =>
    new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: CONFIG.networkPassphrase,
    }).addOperation(
      splitter.call(
        "pay_invoice",
        new Address(payerSigner.publicKey).toScVal(),
        new Address(muxedAddress).toScVal(),
        new Address(tokenId).toScVal(),
        nativeToScVal(amountStroops, { type: "i128" })
      )
    )
  );

  return {
    txHash: res.txHash,
    muxedAddress,
    ledger: res.ledger,
  };
}

export async function sendDirectDepositFlowB(
  payerSigner: WalletSigner,
  splitterId: string,
  invoiceId: bigint,
  tokenId: string,
  amountStroops: bigint
): Promise<PaymentResult> {
  const muxedAddress = encodeInvoiceAddress(splitterId, invoiceId);

  const res = await submitAndWait(payerSigner, (account) => {
    const builder = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: CONFIG.networkPassphrase,
    });
    if (tokenId === CONFIG.nativeXlmSacId) {
      return builder.addSacTransferOperation(muxedAddress, Asset.native(), amountStroops);
    }
    if (tokenId === CONFIG.testnetUsdcSacId) {
      return builder.addSacTransferOperation(
        muxedAddress,
        new Asset("USDC", CONFIG.testnetUsdcIssuer),
        amountStroops
      );
    }
    const tokenContract = new Contract(tokenId);
    return builder.addOperation(
      tokenContract.call(
        "transfer",
        new Address(payerSigner.publicKey).toScVal(),
        new Address(muxedAddress).toScVal(),
        nativeToScVal(amountStroops, { type: "i128" })
      )
    );
  });

  return {
    txHash: res.txHash,
    muxedAddress,
    ledger: res.ledger,
  };
}

export async function settleDepositFlowB(
  ownerSigner: WalletSigner,
  splitterId: string,
  invoiceId: bigint,
  amountStroops: bigint
): Promise<{ txHash: string; ledger: number }> {
  const splitter = new Contract(splitterId);

  const res = await submitAndWait(ownerSigner, (account) =>
    new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: CONFIG.networkPassphrase,
    }).addOperation(
      splitter.call(
        "settle_deposit",
        nativeToScVal(invoiceId, { type: "u64" }),
        nativeToScVal(amountStroops, { type: "i128" })
      )
    )
  );

  return { txHash: res.txHash, ledger: res.ledger };
}

export async function sweepUnassigned(
  ownerSigner: WalletSigner,
  splitterId: string,
  tokenId: string,
  recipient: string,
  amountStroops: bigint
): Promise<{ txHash: string }> {
  const splitter = new Contract(splitterId);

  const res = await submitAndWait(ownerSigner, (account) =>
    new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: CONFIG.networkPassphrase,
    }).addOperation(
      splitter.call(
        "sweep_unassigned",
        new Address(tokenId).toScVal(),
        new Address(recipient.trim()).toScVal(),
        nativeToScVal(amountStroops, { type: "i128" })
      )
    )
  );

  return { txHash: res.txHash };
}

export async function fetchDepositActivity(
  splitterId: string,
  tokenIds: string | string[],
  // Public Soroban Testnet RPC caps single getEvents scans at ~10,000 ledgers; larger spans silently return empty.
  lookbackLedgers = 9_500
): Promise<DepositActivity> {
  const uniqueTokens = Array.from(
    new Set(Array.isArray(tokenIds) ? tokenIds : [tokenIds])
  );
  if (uniqueTokens.length === 0) return { deposits: [], pending: {} };

  const latest = await server.getLatestLedger();
  const startLedger = Math.max(1, latest.sequence - lookbackLedgers);

  const res = await server.getEvents({
    startLedger,
    filters: [
      {
        type: "contract",
        contractIds: uniqueTokens,
        topics: [
          [
            xdr.ScVal.scvSymbol("transfer").toXDR("base64"),
            "*",
            new Address(splitterId).toScVal().toXDR("base64"),
            "*",
          ],
        ],
      },
      {
        type: "contract",
        contractIds: [splitterId],
        topics: [[xdr.ScVal.scvSymbol("invoice_paid").toXDR("base64"), "*", "*"]],
      },
    ],
    limit: 1_000,
  });

  const deposits: MuxedDepositEvent[] = [];
  const payments: AttributedAmount[] = [];

  for (const ev of res.events) {
    try {
      const value = scValToNative(ev.value);
      if (ev.contractId?.contractId() === splitterId) {
        payments.push({
          invoiceId: String(scValToNative(ev.topic[1])),
          tokenId: String(scValToNative(ev.topic[2])),
          amountStroops: BigInt(value.amount),
        });
        continue;
      }
      if (
        !value ||
        typeof value !== "object" ||
        !("to_muxed_id" in value) ||
        !("amount" in value)
      ) {
        continue;
      }

      const raw = value as { amount: bigint | number | string; to_muxed_id: bigint | number | string };
      const muxedId = String(raw.to_muxed_id);
      const fromTopic = ev.topic?.[1];
      const toTopic = ev.topic?.[2];
      const from = fromTopic ? String(scValToNative(fromTopic)) : "Unknown";
      const to = toTopic ? String(scValToNative(toTopic)) : splitterId;

      deposits.push({
        id: ev.id,
        tokenId: ev.contractId?.contractId() ?? uniqueTokens[0],
        txHash: ev.txHash,
        ledger: ev.ledger,
        createdAt: ev.ledgerClosedAt,
        from,
        to,
        amountStroops: BigInt(raw.amount),
        muxedId,
        muxedAddress: encodeInvoiceAddress(splitterId, muxedId),
      });
    } catch {
    }
  }

  deposits.sort((a, b) => b.ledger - a.ledger);
  const pending = computePendingDeposits(
    deposits.map((d) => ({
      invoiceId: d.muxedId,
      tokenId: d.tokenId,
      amountStroops: d.amountStroops,
    })),
    payments
  );
  return { deposits, pending };
}
