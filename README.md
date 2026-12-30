<div align="center">

<img src="docs/logo.svg" alt="Splitweir logo" width="64" height="64" />

# Splitweir

**One link. Instant splits.** Non-custodial, memo-free invoice links on Stellar Protocol 30 (CAP-84).

[![Live Demo · splitweir.pages.dev](https://img.shields.io/badge/Live%20Demo-splitweir.pages.dev-14b8a6?style=flat-square)](https://splitweir.pages.dev)
![Stellar Protocol 30 · CAP-84](https://img.shields.io/badge/Stellar-Protocol%2030%20%C2%B7%20CAP--84-14b8a6?style=flat-square)
![Soroban · Rust](https://img.shields.io/badge/Soroban-Rust-f97316?style=flat-square)
![React · TypeScript](https://img.shields.io/badge/React-TypeScript-38bdf8?style=flat-square)
![Tests · 28 passing](https://img.shields.io/badge/Tests-28%20passing-22c55e?style=flat-square)
![License · MIT](https://img.shields.io/badge/License-MIT-64748b?style=flat-square)

</div>

---

## Inside the App

| Checkout (1-Click Atomic Split) | Dashboard & Payout Flow Sankey |
| :---: | :---: |
| ![Splitweir Checkout](docs/screenshots/checkout.png) | ![Splitweir Dashboard & Payout Flow](docs/screenshots/dashboard.png) |

---

## Who It's For

- **Studios & agencies** — auto-split client invoices into lead, tax reserve, and subcontractors.
- **Co-founders & indie teams** — lock revenue shares on-chain with zero manual bookkeeping.
- **DAOs & nested sub-teams** — route any % straight into another `C…` splitter or vault.
- **Freelancers** — send one clean link; set aside taxes automatically on every payment.

---

## Features

| Feature | What It Does |
| :--- | :--- |
| **Memo-free `W…` links** | Up to $2^{64}$ invoice addresses per contract — zero memos, zero per-invoice deploys. |
| **Instant atomic splits** | 1 tx (`pay_invoice`) distributes to 1–10 `G…` wallets or `C…` contracts; `0` balance held. |
| **Permissionless Flow B** | Clients can send raw tokens to `W…`; anyone can trigger `settle_deposit`. |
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

---

## Quick Start

```bash
pnpm install && pnpm dev
```

Open `http://localhost:5173` — no `.env` required. Defaults connect straight to live Stellar Testnet v2 contracts.

---

## Tests

| Command | Result | Coverage |
| :--- | :--- | :--- |
| `cargo test` | **19 / 19 passed** | Splitter (15) + Factory (4): auth, CEI, permissionless settle, expiry, roles, dust, nested `C…` |
| `pnpm test` | **9 / 9 passed** | Unit math/CSV/Sankey/validation (6) + live Testnet RPC & CAP-84 state checks (3) |
| `pnpm build` | **Passing** | TypeScript strict check + code-split Vite bundle |

---

<details>
<summary><strong>Verified Stellar Testnet v2 Contracts & On-Chain Tx Proofs</strong></summary>

| Component | Identifier |
| :--- | :--- |
| Network | Stellar Testnet (`Protocol 30 "Bell"`) |
| RPC | `https://soroban-testnet.stellar.org` |
| `SplitweirFactory` v2 | [`CAUI4OBQTETH2VTSIG3SMIC6QWZD37MITRU3DPKGOVLUFIASN7DWLKIN`](https://stellar.expert/explorer/testnet/contract/CAUI4OBQTETH2VTSIG3SMIC6QWZD37MITRU3DPKGOVLUFIASN7DWLKIN) |
| Splitter v2 WASM Hash | `fde5745cd1fe6ca89c731952a19b08ff7b90592a51476e17049f0d4129aeba24` (`11,263` B optimized) |
| Factory v2 WASM Hash | `f0df3274704f2c71ad0ae60bb9771a691166496daa8fb76a20c504712c0ae408` (`2,487` B optimized) |
| Demo `MerchantSplitter` v2 | [`CA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQPFE`](https://stellar.expert/explorer/testnet/contract/CA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQPFE) |
| Nested Sub-Team Splitter (`C…`) | [`CDZSYPXVSSNNRMXEKCPLM3KIO3W7DJY6SFOO2TPF27YK3G54E4MYZLEX`](https://stellar.expert/explorer/testnet/contract/CDZSYPXVSSNNRMXEKCPLM3KIO3W7DJY6SFOO2TPF27YK3G54E4MYZLEX) |
| Native XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Testnet USDC SAC | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Fixed `W_1001` (Design Sprint, 10 XLM) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5GMS4` |
| Fixed `W_1002` (Flow B, 5 XLM) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5L5B4` |
| Open `W_1003` (Studio Retainer, Nested `C…`) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5PNQ4` |
| Fixed `W_1004` (Brand System Q1, 25 XLM) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5Q6H4` |
| Fixed `W_1005` (Protocol Audit, 40 XLM, Nested `C…`) | `WA7YLRE242DBVPGDR26KEXIKN7ARKIZWNYQCTIHJAO52R6TN346UQAAAAAAAAAAD5UOW4` |

The demo splitter is seeded with 6 invoices (`#1001`–`#1006`), including `#1003` (open retainer, accepts repeat payments) and `#1006` (`Launch Advisory`, `15 XLM`, with an on-chain `expires_at`). Totals change whenever someone pays; the dashboard shows the current on-chain figures.

| Step | Tx Hash | Result |
| :--- | :--- | :--- |
| Upload Splitter v2 WASM | [`f0d882af...5a70`](https://stellar.expert/explorer/testnet/tx/f0d882af7e86c8273a5746706a482f8552f620c83e937bf87cf5997117a65a70) | Installed `fde5745c...ba24` |
| Upload Factory v2 WASM | [`e6c320ad...e641`](https://stellar.expert/explorer/testnet/tx/e6c320ad6dc259506afc38f7b4faee7d5f174e429e4161936f30d8cdec39e641) | Installed `f0df3274...e408` |
| Deploy Factory v2 | [`6769a5df...020b`](https://stellar.expert/explorer/testnet/tx/6769a5dfab3d0c1c3adc1b7b443022062bdbd2c7eb1b90ccb68db395f5a1020b) | `CAUI4OBQ...LKIN` |
| Deploy Sub-Team Splitter | [`19018b49...ac2f`](https://stellar.expert/explorer/testnet/tx/19018b49128921bbb1426913cd94983621c9a84feae63519ef3918c27c94ac2f) | `CDZSYPXV...ZLEX` |
| Deploy Demo Splitter v2 | [`6170e9ac...443c`](https://stellar.expert/explorer/testnet/tx/6170e9ac38b804831fbe2f8acaf4148a932f58cf8196724e187a828be08a443c) | `CA7YLRE2...QPFE` |
| Create `#1001` (10 XLM) | [`9a4388db...2832`](https://stellar.expert/explorer/testnet/tx/9a4388db53c9e7c8096af3a2ccb70fadce110eaf382c0ff543a3c21dff862832) | 70/20/10 with on-chain roles |
| Create `#1002` (5 XLM) | [`8062a412...6492`](https://stellar.expert/explorer/testnet/tx/8062a412a94d54d202333e89e1b55919706d64b851232f6f035240692d8f6492) | 80/20 Flow B invoice |
| Create `#1003` (Open) | [`650d27ca...639d`](https://stellar.expert/explorer/testnet/tx/650d27ca05be485216606fd9b838f09117927828497e2b7c7d64b2d5ea33639d) | 70/20/10 routing 10% to `C…` |
| Flow A (`pay_invoice` -> `W_1001`) | [`76496ffe...96bc`](https://stellar.expert/explorer/testnet/tx/76496ffec8dc3e3f20ef453b862ab7823ef3217e00094e116d432ab2a4c896bc) | `to_muxed_id: 1001` + atomic 7/2/1 XLM |
| Flow B.1 (Direct SAC -> `W_1002`) | [`2662d2e3...d622`](https://stellar.expert/explorer/testnet/tx/2662d2e3f07b5f2569681e92912bf42db28247f7bc364a48cc3ed698f59dd622) | `to_muxed_id: 1002` (`5 XLM`) |
| Flow B.2 (Permissionless `settle_deposit` `#1002`) | [`c828e354...b2e2`](https://stellar.expert/explorer/testnet/tx/c828e354b621ec0457dcf342fc549558570d486be4ed8b5a34030095378cb2e2) | Settled by non-owner (`4/1 XLM`, `flow: 2`) |
| Flow A Nested `C…` (`pay_invoice` -> `W_1003`) | [`86c2f729...dadc`](https://stellar.expert/explorer/testnet/tx/86c2f7291afe8a3fafdd071bc282b3ea9df9e1bc53b1575a50edaea376d9dadc) | Routed `1 XLM` straight to `CDZSYPXV...ZLEX` |

</details>

---

## License

[MIT](LICENSE)
