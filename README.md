# Splitweir

**One link. Instant splits.**

Non-custodial, memo-free invoice links and instant auto-splitting router built on **Stellar Protocol 30 ("Bell") CAP-84 muxed contract addresses (`W...`)** for **Stellar Hacks: Full Orbit**.

## What It Does

A *weir* splits one incoming flow into exact proportional channels. Splitweir gives every merchant a personal, non-custodial `MerchantSplitter` contract deployed through a minimal shared-WASM `SplitweirFactory`:

- Up to $2^{64}$ unique 69-character **`W...`** invoice deposit addresses per contract — zero memos, zero per-invoice deploys, zero extra account reserves.
- Zero cross-merchant commingling and zero Splitweir admin, pause, upgrade, or drain keys.
- Atomic splits across up to 10 recipients (`G...` wallets **or** `C...` contracts/vaults/nested splitters; basis points summing to `10,000`; integer-division dust goes deterministically to `splits[0]`).

## Features

- **Dual CAP-84 Payment Flows:** Atomic 1-tx checkout (`pay_invoice`) and direct raw `W...` transfer reconciliation (`settle_deposit` + live `to_muxed_id` RPC event scan).
- **Freighter Wallet + Instant Demo Mode:** Connect Freighter with an automatic Testnet signing guard, or test immediately with ephemeral Friendbot-funded `sessionStorage` demo keys.
- **Multi-Asset Invoicing:** Native **XLM**, verified Testnet **USDC**, or any custom `C...` Stellar Asset Contract (SAC).
- **Composable `C...` Contract Recipients:** Route shares directly to treasuries, yield vaults, or another Splitweir contract in one atomic transaction.
- **Hosted Client Checkout (`?mode=pay`):** Shareable clean payment page separated from the **Merchant Dashboard** (KPIs, invoice management, live deposit feed, `Settle`, `Sweep`).
- **Verifiable Receipts & Accounting Export:** Printable/PDF payment receipt with Stellar Expert QR verification, formula-safe CSV export (`=`, `+`, `-`, `@` sanitized), and reusable split presets.

## Dual Payment Flows (CAP-84)

Because SAC transfers to `W...` do not invoke a receiver callback, Splitweir supports both flows end-to-end:

1. **Flow A — Atomic Split (`pay_invoice`):** Payer routes through SAC `transfer(payer, muxed_dest, amount)` (emitting native `to_muxed_id`) and splits 100% across recipients in one transaction (`0` balance held).
2. **Flow B — Raw `W...` Deposit + Reconciliation (`settle_deposit`):** Payer transfers directly to a raw `W...` address (CLI or `addSacTransferOperation`). The app scans public RPC `getEvents` for `to_muxed_id` and lets the contract owner settle and split on-chain (`sweep_unassigned` recovers stray tokens).

## Verified Stellar Testnet Deployments

| Component | Identifier |
|---|---|
| Network | Stellar Testnet (`Protocol 30 "Bell"`) |
| RPC | `https://soroban-testnet.stellar.org` |
| `SplitweirFactory` | [`CC4Y5BXAAZDYEJMECK3YBN5GRSTM3CFFXTU6S7OW2OG7C3UQ55UGDX6B`](https://stellar.expert/explorer/testnet/contract/CC4Y5BXAAZDYEJMECK3YBN5GRSTM3CFFXTU6S7OW2OG7C3UQ55UGDX6B) |
| Splitter WASM Hash | `b56f69ba519166aca2848dd55c37c41c5965615f64ed90d81acf650004b24ca5` |
| Demo `MerchantSplitter` | [`CBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZE6LQ`](https://stellar.expert/explorer/testnet/contract/CBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZE6LQ) |
| Native XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Testnet USDC SAC | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Open-Amount `W_1003` | `WBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZEAAAAAAAAAAD5MMJG` |
| Fixed `W_1001` | `WBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZEAAAAAAAAAAD5FNLG` |
| Fixed `W_1002` | `WBTIV6XCKF2LA3K7SWJMHOI4WYH3SUUQE4FOKMJSIBGHVFTDVVNZEAAAAAAAAAAD5I4YG` |

### Verified On-Chain Transactions

| Step | Tx Hash | Result |
|---|---|---|
| Upload Splitter WASM | [`f33f9c28...412f`](https://stellar.expert/explorer/testnet/tx/f33f9c28b5a90990d441b6a16db30035c6e409880024d642d51d60983eb7412f) | Installed `b56f69ba...ca5` |
| Upload Factory WASM | [`4029a3b7...fc14`](https://stellar.expert/explorer/testnet/tx/4029a3b7497387fe24e23480eabc89817fd87523f9e2219c50795e258e95fc14) | Installed `e94c7b33...c36` |
| Deploy Factory | [`f529903f...43f1`](https://stellar.expert/explorer/testnet/tx/f529903f4f53dd1e81ce11beee6fe6b5c95816111768c01eb1631c2d7c0843f1) | `CC4Y5BXAA...DX6B` |
| `deploy_merchant` | [`37226723...47c2`](https://stellar.expert/explorer/testnet/tx/3722672342a054bd331fafe9483cf8496e0911e8ae1db792e92db8286cb547c2) | `CBTIV6XCK...E6LQ` |
| Create `#1001` (10 XLM) | [`a729e33a...8c43`](https://stellar.expert/explorer/testnet/tx/a729e33add068be28be8809279cbb10b594808ee2edb678ae67dffec018b8c43) | Fixed 70/20/10 split |
| Create `#1002` (5 XLM) | [`f2bee3e3...4b7e`](https://stellar.expert/explorer/testnet/tx/f2bee3e35d8230ff225356288e6f17bb7c21bea107fd895cc5aad59b403a4b7e) | Fixed 80/20 split |
| Create `#1003` (Open) | [`42e8bb1c...6273`](https://stellar.expert/explorer/testnet/tx/42e8bb1cd98a888a6bd7b42968488e41a9f34fff0fa583606753c53edabd6273) | Open-amount 70/20/10 link |
| Flow A (`pay_invoice` -> `W_1001`) | [`34be5613...030e`](https://stellar.expert/explorer/testnet/tx/34be5613d6cd73069b8a1a6da3dff2abe21e59470068f8ad437cd6aa373b030e) | `to_muxed_id: 1001` + atomic 7/2/1 XLM |
| Flow B.1 (Direct SAC -> `W_1002`) | [`e99e9869...f433`](https://stellar.expert/explorer/testnet/tx/e99e9869579e120dd12affe48817e5a27d88d578ebf14dfda81844dee34ef433) | `to_muxed_id: 1002` (`50000000` stroops) |
| Flow B.2 (`settle_deposit` `#1002`) | [`0433973e...7d84`](https://stellar.expert/explorer/testnet/tx/0433973e4080c9ee14c3638aa5fc643a313423df5e0d8db2e57281a3e2ad7d84) | Split 4/1 XLM (`flow: 2`) |

## How to Run

### Prerequisites
- Node.js `22.12+` and `pnpm` (`12.x`)
- Optional (contracts): Rust + `wasm32v1-none` + `stellar` CLI `30.0.1`

### Start the App (One Command)

```bash
pnpm install && pnpm dev
```

Open `http://localhost:5173`. No `.env` or secrets required — defaults point to the live Testnet deployments above. Copy `.env.example` to `.env` only to override contract IDs.

### Tests & Builds

```bash
cargo test    # 17 Soroban tests (13 splitter + 4 factory: auth, bounds, overflow, dust, nested C... recipient, salt isolation)
pnpm test     # 8 Node tests (5 pure unit: split math, stroop parsing, CSV formula safety, validation + 3 live Testnet state/RPC checks)
pnpm build    # TypeScript check + Vite production bundle
```

### Static Hosting (Cloudflare Pages — Zero Server Required)

- Build command: `pnpm install --frozen-lockfile && pnpm build`
- Output directory: `web/dist`
- Env var: `NODE_VERSION=22`

### 60-Second Demo

1. Land on **Checkout** — Invoice `#1003` (open-amount, 70/20/10) renders live in the Weir flow diagram with real Testnet recipient balances.
2. Click **Pay & Split 10 XLM** — auto-funds a session Testnet payer via Friendbot (or sign with **Freighter** via **Connect**), executes atomic Flow A on-chain, flashes `+7 / +2 / +1` deltas, and updates **Recent on-chain activity**.
3. Click **Receipt** for the printable, QR-verified payment receipt, or click **Client view** / **Share link** (`?mode=pay`) to preview the hosted client checkout page.
4. Open **Dashboard** for KPIs, **Export CSV** (formula-sanitized), live `to_muxed_id` deposits, and Flow B **Settle**.
5. Open **Create** to deploy your own `MerchantSplitter`, choose `XLM`, `USDC`, or custom SAC, apply/save split presets, and route shares to `G...` wallets or `C...` contracts.

## Security & Scope Notes

- **Non-custodial contracts:** Zero Splitweir admin, pause, upgrade, or drain keys. Strict `owner.require_auth()` / `payer.require_auth()`, checked arithmetic, CAP-84 destination validation, and `owner + salt` hashing in the factory.
- **Frontend hardening:** Spreadsheet formula-injection sanitization in CSV exports, Freighter Testnet network enforcement before signing, sanitized URL `?roles=` labels paired with real on-chain addresses, and zero backend/secrets.
- **Flow B owner trust:** In Flow B (raw `W...` deposits), `settle_deposit` and `sweep_unassigned` are owner-gated until settled; Flow A is strictly atomic (`0` held).
- **Pre-Mainnet items:** Permissionless `settle_deposit`, Checks-Effects-Interactions ordering ahead of untrusted non-SAC custom tokens, paginated invoice IDs, and an independent Soroban security audit before holding real Mainnet value.
- **Testnet wallet UX:** Consumer wallet Send forms do not yet widely accept raw `W...` strings. Demo Mode uses ephemeral Friendbot-funded keys kept only in browser `sessionStorage`.
- **Direct RPC lookback:** The live event feed scans the latest `9,500` Testnet ledgers directly from public RPC (no centralized indexer).

## License

[MIT](LICENSE)
