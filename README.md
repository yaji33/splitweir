<div align="center">

<img src="docs/logo.svg" alt="Splitweir logo" width="64" height="64" />

# Splitweir

**You’re not the team’s bank.** Send one invoice link, and everyone gets their share when the client pays. Non-custodial and memo-free, on Stellar Protocol 30 (CAP-84).

[Live demo](https://splitweir.pages.dev) · [Watch the 49-second video](https://youtu.be/iazprYUhBxM)

[![Live Demo · splitweir.pages.dev](https://img.shields.io/badge/Live%20Demo-splitweir.pages.dev-14b8a6?style=flat-square)](https://splitweir.pages.dev)
![Stellar Protocol 30 · CAP-84](https://img.shields.io/badge/Stellar-Protocol%2030%20%C2%B7%20CAP--84-14b8a6?style=flat-square)
![Soroban · Rust](https://img.shields.io/badge/Soroban-Rust-f97316?style=flat-square)
![React · TypeScript](https://img.shields.io/badge/React-TypeScript-38bdf8?style=flat-square)
![Tests · 31 passing](https://img.shields.io/badge/Tests-31%20passing-22c55e?style=flat-square)
![License · MIT](https://img.shields.io/badge/License-MIT-64748b?style=flat-square)

</div>

---

## Inside the App

| Checkout (1-Click Atomic Split) | Dashboard & Payout Flow Sankey |
| :---: | :---: |
| ![Splitweir Checkout](docs/screenshots/checkout.png) | ![Splitweir Dashboard & Payout Flow](docs/screenshots/dashboard.png) |

---

## Who It's For

**Design and dev studios and agencies that split every client invoice.** A client pays one link, and in the same transaction the lead, the tax reserve and each subcontractor get their share. Nobody has to collect the full amount, work out the cuts and send three more transfers.

The same contract also works for co-founders sharing revenue, freelancers setting tax aside, and teams routing a share into another `C…` splitter.

---

## Features

| Feature | What It Does |
| :--- | :--- |
| **Memo-free `W…` links** | Up to $2^{64}$ invoice addresses per contract — zero memos, zero per-invoice deploys. |
| **Instant atomic splits** | 1 tx (`pay_invoice`) distributes to 1–10 `G…` wallets or `C…` contracts; `0` balance held. |
| **Direct deposits (Flow B)** | Clients can send raw tokens to `W…` with no contract call; the splitter owner then settles them. |
| **On-chain roles & expiry** | Recipient roles (`32 B`) and due dates (`expires_at`) live in contract storage, not URL params. |
| **Payout Flow Sankey** | Visual `Invoices → recipients` accounting with live settlements and formula-safe CSV export. |
| **Multi-wallet + 1-click Demo** | Albedo, Varial, xBull, Rabet, LOBSTR, or auto-funded Testnet Demo Mode. |

---

## System Architecture

```mermaid
flowchart LR
  Payer["Client / Wallet"] -->|"Pay W… (no memo)"| Splitter["MerchantSplitter\n(Isolated Contract)"]
  Factory["SplitweirFactory\n(Shared WASM)"] -.->|"Deploys"| Splitter
  Splitter -->|"70%"| Studio["Lead Studio (G…)"]
  Splitter -->|"20%"| Tax["Tax Reserve (G…)"]
  Splitter -->|"10%"| Sub["Sub-Team Weir (C…)"]
```

- **Isolated per merchant:** Each contract has its own owner and zero Splitweir admin, pause, or drain keys.
- **Safe math & flow:** CEI reentrancy ordering (`record_payment` before external token calls) and deterministic stroop dust conservation to `splits[0]`.

### Why Flow B settlement is owner-only

- **Flow A (`pay_invoice`) is atomic and trustless.** The contract reads the invoice ID from the `W…` address and splits the payment in the same transaction. The owner has no part in it.
- **Flow B (a raw transfer to `W…`) can't be verified on-chain.** CAP-84 has no `receive()` hook, so our contract never runs when tokens arrive. The invoice ID exists only as `to_muxed_id` in the token's transfer event, and contracts can't read events.
- **So `settle_deposit` requires the owner's signature.** If anyone could call it, an attacker could claim a deposit meant for invoice A as a payment for their own invoice B. Our v2 contract had this flaw. v3 fixes it, and `test_non_owner_cannot_misattribute_flow_b_deposit` keeps it fixed.
- **The dashboard reconciles from events.** It adds up the `to_muxed_id` transfers for each invoice, subtracts recorded payments, and only offers to settle the remainder. It covers about the last 13 hours of events (9,500 ledgers); settle older deposits with the CLI.

**Trust trade-off:** until a Flow B deposit is settled, the client relies on the merchant to settle it correctly, because the owner can also move unsettled funds with `sweep_unassigned`. Use Flow A when that matters.

---

## How to run

```bash
pnpm install && pnpm dev
```

Open `http://localhost:5173` — no `.env` required. Defaults connect straight to live Stellar Testnet v3 contracts.

**Try Flow B end to end:** the public demo splitter belongs to us, so only we can settle deposits on it. Open **Create Split**, deploy your own (free, no wallet needed), create an invoice, then use **Send Raw W…** and **Settle now**.

---

## Tests

| Command | Result | Coverage |
| :--- | :--- | :--- |
| `stellar contract build && cargo test` | **20 / 20 passed** | Splitter (16) + Factory (4): auth, deposit misattribution, CEI, expiry, roles, dust, nested `C…` |
| `pnpm test` | **11 / 11 passed** | Unit math, reconciliation, errors, CSV, Sankey, validation (8) + live Testnet RPC & CAP-84 state checks (3) |
| `pnpm build` | **Passing** | TypeScript strict check + code-split Vite bundle |

The factory tests import the compiled splitter WASM, so build the contracts before running `cargo test`.

---

<details>
<summary><strong>Verified Stellar Testnet v3 Contracts & On-Chain Tx Proofs</strong></summary>

| Component | Identifier |
| :--- | :--- |
| Network | Stellar Testnet (`Protocol 30 "Bell"`) |
| RPC | `https://soroban-testnet.stellar.org` |
| `SplitweirFactory` v3 | [`CACJCDYZTAM2WQVDLJ5O5ISY6VAYH5EK24FAHALR3ORQSIAMZW2UFEH2`](https://stellar.expert/explorer/testnet/contract/CACJCDYZTAM2WQVDLJ5O5ISY6VAYH5EK24FAHALR3ORQSIAMZW2UFEH2) |
| Splitter v3 WASM Hash | `322223bf300e1c32396bdb8788ad38e535aea809106620ab47084c6555460b1d` (`11,233` B optimized) |
| Factory WASM Hash (unchanged from v2) | `f0df3274704f2c71ad0ae60bb9771a691166496daa8fb76a20c504712c0ae408` (`2,487` B optimized) |
| Demo `MerchantSplitter` v3 | [`CDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4POG`](https://stellar.expert/explorer/testnet/contract/CDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4POG) |
| Nested Sub-Team Splitter (`C…`) | [`CBMEEYQ7QUETUJPSJ4WZLCGWX5WUMUY422EIRTXDFXMGNX2IOGHVB2QL`](https://stellar.expert/explorer/testnet/contract/CBMEEYQ7QUETUJPSJ4WZLCGWX5WUMUY422EIRTXDFXMGNX2IOGHVB2QL) |
| Native XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Testnet USDC SAC | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Fixed `W_1001` (Design Sprint, 10 XLM) | `WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5HTJI` |
| Fixed `W_1002` (Flow B, 5 XLM) | `WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5KC2I` |
| Open `W_1003` (Studio Retainer, Nested `C…`) | `WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5OSLI` |
| Fixed `W_1004` (Brand System Q1, 25 XLM) | `WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5RB4I` |
| Fixed `W_1005` (Protocol Audit, 40 XLM, Nested `C…`) | `WDDCPEIXYXJ276X2DGUD7PYEOKV3VQXGN2BS4NQA7SXNCMZM2ONK4AAAAAAAAAAD5VRNI` |

The demo splitter is seeded with 6 invoices (`#1001`–`#1006`), including `#1003` (open retainer, accepts repeat payments) and `#1006` (`Launch Advisory`, `15 XLM`, with an on-chain `expires_at`). Totals change whenever someone pays; the dashboard shows the current on-chain figures.

| Step | Tx Hash | Result |
| :--- | :--- | :--- |
| Upload Splitter v3 WASM | [`2ff54cfb...aada`](https://stellar.expert/explorer/testnet/tx/2ff54cfba56f036773e5bf66db990f4d36d5a6b04c7da99bbd9541641bbaaada) | Installed `322223bf...0b1d` |
| Deploy Factory v3 | [`c84bccf5...8b1a`](https://stellar.expert/explorer/testnet/tx/c84bccf5c080869a38869b700a0eee4b5ee4b7604344358063b342bc38a58b1a) | `CACJCDYZ...FEH2` |
| Deploy Sub-Team Splitter | [`e4baf94a...7149`](https://stellar.expert/explorer/testnet/tx/e4baf94a33287495883980943536a8d9f89f5eb385e1f6a33a15510490827149) | `CBMEEYQ7...B2QL` |
| Deploy Demo Splitter v3 | [`a5232def...15d7`](https://stellar.expert/explorer/testnet/tx/a5232defd2d94579be91849564b2324b3e6e3b17c38fc3f216493c3bc02315d7) | `CDDCPEIX...4POG` |
| Create `#1001` (10 XLM) | [`02decdbf...2c60`](https://stellar.expert/explorer/testnet/tx/02decdbff8c96b74e900efd282465cc279ff32f6de3e6eb57bc8536d45f42c60) | 70/20/10 with on-chain roles |
| Create `#1002` (5 XLM) | [`ee515005...9534`](https://stellar.expert/explorer/testnet/tx/ee5150056d0cf8442c2d65f7158dece8ae441585a9639bcce2e9baf468ec9534) | 80/20 Flow B invoice |
| Create `#1003` (Open) | [`8f824b20...762a`](https://stellar.expert/explorer/testnet/tx/8f824b20f8ef44448c8e4181ff3ab7636c4856106482e9e97f6bf3cf3c93762a) | 70/20/10 routing 10% to `C…` |
| Flow A (`pay_invoice` -> `W_1001`) | [`3e884df0...8a9b`](https://stellar.expert/explorer/testnet/tx/3e884df05beb2c947373bac17b342f3c1c70fcbae92e0e1654d5baeadd068a9b) | `to_muxed_id: 1001` + atomic 7/2/1 XLM |
| Flow B.1 (Direct SAC -> `W_1002`) | [`bd50311d...8f86`](https://stellar.expert/explorer/testnet/tx/bd50311de854279f530dca8e2c36d23f5899564403e05303ba8fa4f10ced8f86) | `to_muxed_id: 1002` (`5 XLM`) |
| Flow B.2 (Owner `settle_deposit` `#1002`) | [`55a3d8ed...d751`](https://stellar.expert/explorer/testnet/tx/55a3d8eda7107cc91022190e679f35baa597c8a66cb211e059db8ab50a50d751) | Settled by owner (`4/1 XLM`, `flow: 2`) |
| Flow A Nested `C…` (`pay_invoice` -> `W_1003`) | [`7edcc75b...053f`](https://stellar.expert/explorer/testnet/tx/7edcc75bdba4e988b8d72d178a2de31dea074aab421ac2e743a870f56bb2053f) | Routed `1 XLM` straight to `CBMEEYQ7...B2QL` |

</details>

---

## License

[MIT](LICENSE)
