# Splitweir

**One link. Instant splits.**

Non-custodial, memo-free invoice links and instant auto-splitting router built on **Stellar Protocol 30 ("Bell") CAP-84 muxed contract addresses (`W...`)** for **Stellar Hacks: Full Orbit**.

## What It Does

A *weir* splits one incoming flow into exact proportional channels. Splitweir gives every merchant a personal, non-custodial `MerchantSplitter` contract deployed through a minimal shared-WASM `SplitweirFactory`:

- Up to 2^64 unique 69-character **`W...`** invoice deposit addresses per contract — zero memos, zero per-invoice deploys, zero extra account reserves.
- Zero cross-merchant commingling and zero Splitweir admin, pause, upgrade, or drain keys.
- **On-chain recipient roles & optional due dates (`expires_at`)** stored directly inside each `MerchantSplitter` invoice — verifiable by any client without trusting URL parameters.
- Atomic splits across up to 10 recipients (`G...` wallets **or** `C...` contracts/vaults/nested splitters; basis points summing to `10,000`; integer-division dust goes deterministically to `splits[0]`).

## Features

- **Dual CAP-84 Payment Flows (Permissionless Settlement):** Atomic 1-tx checkout (`pay_invoice`) and direct raw `W...` deposit reconciliation (`settle_deposit`, callable by **any** wallet once funded, plus **Settle now** right in the Flow B banner).
- **Multi-Wallet (`@creit.tech/stellar-wallets-kit`) + Auto-Funded Demo Mode:** Connect Albedo (zero-install web popup), Varial, xBull, Rabet, or LOBSTR with an automatic Testnet signing guard, or test in 1 click with auto-funded `sessionStorage` demo keys.
- **Multi-Asset Invoicing:** Native **XLM**, verified Testnet **USDC**, or any custom `C...` Stellar Asset Contract (SAC).
- **Composable `C...` Contract Recipients:** Demo Invoices `#1003` (`10%`) and `#1005` (`25%`) route straight to a live nested `MerchantSplitter` (`Sub-Team Weir`, `CDZSYPXV...ZLEX`) in one atomic transaction.
- **Hosted Client Checkout (`?mode=pay`), Dashboard & Payout Flow Sankey:** Clean payment page separated from the sidebar workspace, animated Weir diagram, **Cumulative Payout Flow Sankey (`Invoices → recipients`)**, invoice-scoped settlement ledger, 1-click `Copy link` / `View receipt`, HTML **Embed** snippet, and downloadable SVG QR codes.
- **Verifiable Receipts & Accounting Export:** Printable/PDF payment receipt with Stellar Expert QR verification, formula-safe CSV export (`=`, `+`, `-`, `@` sanitized), and reusable split presets.

## Verified Stellar Testnet v2 Deployments

| Component | Identifier |
|---|---|
| Network | Stellar Testnet (`Protocol 30 "Bell"`) |
| RPC | `https://soroban-testnet.stellar.org` |
| `SplitweirFactory` v2 | [`CAUI4OBQTETH2VTSIG3SMIC6QWZD37MITRU3DPKGOVLUFIASN7DWLKIN`](https://stellar.expert/explorer/testnet/contract/CAUI4OBQTETH2VTSIG3SMIC6QWZD37MITRU3DPKGOVLUFIASN7DWLKIN) |
| Splitter v2 WASM Hash | `fde5745cd1fe6ca89c731952a19b08ff7b90592a51476e17049f0d4129aeba24` (`11,263` B optimized) |
| Factory v2 WASM Hash | `f0df3274704f2c71ad0ae60bb9771a691166496daa8fb76a20c504712c0ae408` (`2,487` B optimized) |
| Demo `MerchantSplitter` v2 | [`CA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQPFE`](https://stellar.expert/explorer/testnet/contract/CA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQPFE) |
| Nested Sub-Team Splitter (`C...`) | [`CDZSYPXVSSNNRMXEKCPLM3KIO3W7DJY6SFOO2TPF27YK3G54E4MYZLEX`](https://stellar.expert/explorer/testnet/contract/CDZSYPXVSSNNRMXEKCPLM3KIO3W7DJY6SFOO2TPF27YK3G54E4MYZLEX) |
| Native XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Testnet USDC SAC | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Open-Amount `W_1003` (Nested `C...`) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5PNQ4` |
| Fixed `W_1001` | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5GMS4` |
| Fixed `W_1002` | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5L5B4` |
| Fixed `W_1004` (Brand System Q1, 25 XLM) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5Q6H4` |
| Fixed `W_1005` (Protocol Audit, 40 XLM, Nested `C...`) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5UOW4` |

The demo splitter currently holds 6 live Testnet invoices (`#1001`–`#1006`): `90 XLM` routed across 5 funded invoices (`#1001`, `#1002`, `#1003`, `#1004`, `#1005`), plus `#1003` (open-amount retainer) and `#1006` (`Launch Advisory`, `15 XLM`, open with a live `expires_at` deadline).

### Verified v2 On-Chain Transactions

| Step | Tx Hash | Result |
|---|---|---|
| Upload Splitter v2 WASM | [`f0d882af...5a70`](https://stellar.expert/explorer/testnet/tx/f0d882af7e86c8273a5746706a482f8552f620c83e937bf87cf5997117a65a70) | Installed `fde5745c...ba24` |
| Upload Factory v2 WASM | [`e6c320ad...e641`](https://stellar.expert/explorer/testnet/tx/e6c320ad6dc259506afc38f7b4faee7d5f174e429e4161936f30d8cdec39e641) | Installed `f0df3274...e408` |
| Deploy Factory v2 | [`6769a5df...020b`](https://stellar.expert/explorer/testnet/tx/6769a5dfab3d0c1c3adc1b7b443022062bdbd2c7eb1b90ccb68db395f5a1020b) | `CAUI4OBQ...LKIN` |
| Deploy Sub-Team Splitter | [`19018b49...ac2f`](https://stellar.expert/explorer/testnet/tx/19018b49128921bbb1426913cd94983621c9a84feae63519ef3918c27c94ac2f) | `CDZSYPXV...ZLEX` |
| Deploy Demo Splitter v2 | [`6170e9ac...443c`](https://stellar.expert/explorer/testnet/tx/6170e9ac38b804831fbe2f8acaf4148a932f58cf8196724e187a828be08a443c) | `CA7YLRE2...QPFE` |
| Create `#1001` (10 XLM) | [`9a4388db...2832`](https://stellar.expert/explorer/testnet/tx/9a4388db53c9e7c8096af3a2ccb70fadce110eaf382c0ff543a3c21dff862832) | 70/20/10 with on-chain roles |
| Create `#1002` (5 XLM) | [`8062a412...6492`](https://stellar.expert/explorer/testnet/tx/8062a412a94d54d202333e89e1b55919706d64b851232f6f035240692d8f6492) | 80/20 Flow B invoice |
| Create `#1003` (Open) | [`650d27ca...639d`](https://stellar.expert/explorer/testnet/tx/650d27ca05be485216606fd9b838f09117927828497e2b7c7d64b2d5ea33639d) | 70/20/10 routing 10% to `C...` |
| Flow A (`pay_invoice` -> `W_1001`) | [`76496ffe...96bc`](https://stellar.expert/explorer/testnet/tx/76496ffec8dc3e3f20ef453b862ab7823ef3217e00094e116d432ab2a4c896bc) | `to_muxed_id: 1001` + atomic 7/2/1 XLM |
| Flow B.1 (Direct SAC -> `W_1002`) | [`2662d2e3...d622`](https://stellar.expert/explorer/testnet/tx/2662d2e3f07b5f2569681e92912bf42db28247f7bc364a48cc3ed698f59dd622) | `to_muxed_id: 1002` (`5 XLM`) |
| Flow B.2 (Permissionless `settle_deposit` `#1002`) | [`c828e354...b2e2`](https://stellar.expert/explorer/testnet/tx/c828e354b621ec0457dcf342fc549558570d486be4ed8b5a34030095378cb2e2) | Settled by non-owner (`4/1 XLM`, `flow: 2`) |
| Flow A Nested `C...` (`pay_invoice` -> `W_1003`) | [`86c2f729...dadc`](https://stellar.expert/explorer/testnet/tx/86c2f7291afe8a3fafdd071bc282b3ea9df9e1bc53b1575a50edaea376d9dadc) | Routed `1 XLM` straight to `CDZSYPXV...ZLEX` |

## How to Run

### Prerequisites
- Node.js `22.12+` and `pnpm` (`12.x`)
- Optional (contracts): Rust + `wasm32v1-none` + `stellar` CLI `30.0.1`

### Start the App (One Command)

```bash
pnpm install && pnpm dev
```

Open `http://localhost:5173`. No `.env` or secrets required — defaults point to the live Testnet v2 deployments above.

### Tests & Builds

```bash
cargo test    # 19 Soroban tests (15 splitter + 4 factory: auth, CEI, permissionless settle, expiry, roles, overflow, dust, nested C...)
pnpm test     # 9 Node tests (6 unit + 3 live Testnet state/on-chain role/nested C.../RPC checks)
pnpm build    # TypeScript check + code-split Vite production bundle
```

### Static Hosting (Cloudflare Pages — Zero Server Required)

- Build command: `pnpm install --frozen-lockfile && pnpm build`
- Output directory: `web/dist`
- Env var: `NODE_VERSION=22`

### 60-Second Demo

1. Land on **Checkout** — Invoice `#1003` (open-amount, 70/20/10) renders live with on-chain roles (`Lead Studio`, `Tax Reserve`, and nested `C...` contract **`Sub-Team Weir`**) and real balances.
2. Click **Pay & Split 10 XLM** — runs atomic Flow A on-chain (Demo Payer or any Stellar Wallets Kit wallet), flashes `+7 / +2 / +1` deltas, and updates **Settlements for #1003**.
3. Click **Send Raw W…** -> **Settle now** — sends a memo-free Flow B deposit and settles it **permissionlessly** from the payer wallet.
4. Open **Dashboard** to inspect the **Payout Flow Sankey** (`90 XLM` across 5 funded invoices → 4 recipients), **Live settlements** feed, `View receipt` (printable QR-verified receipt), `Copy link`, and formula-safe **Export CSV**.
5. Open **Create Split** to deploy your own `MerchantSplitter`, preview splits on the full-width live Weir diagram, pick `XLM`/`USDC`/custom SAC, set expiry (`None | 24h | 7d | 30d`), use **Split evenly** or presets, and publish on-chain roles.

## Security & Scope Notes

- **Contract hardening (v2):** Checks-Effects-Interactions (`record_payment` persisted before external token calls), permissionless Flow B `settle_deposit`, on-chain role/label bounds (`32`/`64` chars), expiry enforcement (`expires_at`), checked arithmetic (including factory counter), CAP-84 destination checks, and `owner + salt` hashing.
- **Frontend hardening:** CSV formula-injection sanitization (`=`, `+`, `-`, `@`, `\t`, `\r`), wallet Testnet network enforcement before signing, on-chain role verification, and zero backend/secrets.
- **Remaining pre-Mainnet notes:** `sweep_unassigned` remains owner-gated for stray tokens (Flow A holds `0` balance; settled Flow B holds `0`). Paginate `InvoiceIds` for high-volume merchants and complete an independent Soroban security audit before holding real Mainnet value.
- **Testnet wallet UX:** Consumer wallet Send forms do not yet widely accept raw `W...` strings. Demo Mode uses ephemeral Friendbot-funded keys kept only in browser `sessionStorage`.

## License

[MIT](LICENSE)
