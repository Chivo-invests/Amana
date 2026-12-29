# Amana

**Get paid for work, safely.** Amana holds the client's payment in escrow until the job is done, then pays the worker and saves part of it automatically.

*Amana* means trust and safekeeping in Hausa, Arabic and Swahili.

📄 **[Read the full product pitch (PDF)](docs/PRODUCT-PITCH.pdf)**

## The pitch

In Nigeria, paid work often runs on blind trust. Pay first and the worker may not deliver. Work first and the client may not pay. This hurts **freelancers** serving clients abroad, and **artisans** (plumbers, electricians, tailors, carpenters, painters) and the people who hire them.

With Amana, the worker sends an invoice, the client pays into escrow, the worker delivers, and the money is released by the client or, if both opted in, by an AI-assisted policy after a review window.

**Vision: photo-proof for artisans** *(planned, not built yet)*. A plumber is hired to fix a broken sink. The client pays the invoice. Before starting, the plumber photographs the sink; after finishing, he photographs it again and submits both. If the client doesn't respond in time, AI compares the photos. If it is confident the job is done, the worker is paid. If not, the money stays in escrow for the client to decide.

## Stellar Full Orbit 2026 themes

How Amana maps to the hackathon's idea list.

| Idea | In Amana | State |
|---|---|---|
| **Deposit from any chain** | Clients pay with USDC from Base Sepolia or Arbitrum Sepolia; Circle CCTP and CctpForwarder bring it to the escrow contract | Built |
| **No seed phrase, no fees** | Passkey smart accounts with sponsored transactions | Built |
| **One contract, a million deposit addresses** | One contract serves every invoice, each with its own `muxed_id` for deposits. Native muxed contract addresses are not wired in yet | Partial |
| **Agent wallet with real limits** | The same principle applied to escrow: AI recommends, while opt-in, a confidence threshold and an optional amount cap limit what auto-release can do. No x402 or MPP | Related |
| **Yield router** | A yield adapter interface for DeFindex or Blend; today a funded testnet reserve pays demo yield, with no routing | Early groundwork |

## Features

| Feature | What it does |
|---|---|
| Invoices and payment links | Create an invoice and share one link |
| Escrow on Stellar | A Soroban contract holds the USDC until release |
| Passkey sign-in | Fingerprint or face, no seed phrase, sponsored fees |
| Cross-chain payment | Pay with USDC on Base Sepolia or Arbitrum Sepolia through Circle CCTP |
| Auto-save split | Choose how much of each payment goes to savings |
| Demo yield | About 5% APY from a funded testnet reserve (not real returns) |
| Milestones | Submit links and a delivery note; client accepts or rejects |
| AI review | Reads the note and public linked pages, gives a recommendation and confidence |
| Opt-in auto-release | After the review window, releases only if guardrails pass; otherwise the client decides |
| Dashboard | Invoices, balances, savings, activity and an auto-release timeline |

## Who it's for

- **Freelancers** (designers, developers, writers) paid by international clients.
- **Artisans** doing physical work for local customers *(vision)*.
- **Clients** who want to pay only for work that gets done.

## User flow

```mermaid
flowchart LR
  A[Worker creates invoice] --> B[Client pays into escrow]
  B --> C[Worker delivers]
  C --> D{Client responds?}
  D -- Releases --> E[Worker paid, savings split]
  D -- Rejects --> F[Funds stay in escrow]
  D -- No response, auto-release on --> G{AI and guardrails pass?}
  G -- Yes --> E
  G -- No --> F
```

## Business advantages

- **One product, two markets:** digital freelancers and local artisans share the same escrow flow.
- **Trust on both sides:** the worker sees the money is there; the client keeps control until release.
- **Reasons to return:** savings and a history of completed jobs.
- **Possible revenue** *(proposed, not implemented)*: a small release fee, a share of real yield, business plans.

## Status and limits

Testnet hackathon project. **Do not use with real money.**

- No refunds or disputes: once paid, funds can only be released to the worker.
- The claim secret is created in the worker's browser, so the client is not the only one who can release.
- Milestone and policy endpoints are not authenticated.
- The AI can't read images or pages behind a sign-in, and there is no photo upload.
- No Naira pay-in or cash-out.

## Technical details

### Layout

```
contracts/amana-core/    Soroban escrow, savings, yield reserve
contracts/yield-adapters/ External yield adapter stubs
apps/web/                SvelteKit app
apps/relayer/            Indexer, milestones, AI review, auto-release worker
packages/cctp-helpers/   EVM burn encoding and hook data
scripts/                 Testnet deploy and yield funding
docs/                    Design and phase documents
```

### Run it locally

Needs Node 22.12+, pnpm and PostgreSQL. From the repo root:

```bash
for d in apps/web/src/lib/stellar/bindings apps/web/src/lib/stellar/usdc-bindings; do
  (cd "$d" && pnpm install --ignore-workspace && pnpm run build)
done
(cd packages/cctp-helpers && pnpm install --ignore-workspace)

# Relayer: fill in .env first
(cd apps/relayer && cp .env.example .env && pnpm install && pnpm db:migrate && pnpm dev)

# Web, in a second terminal
cd apps/web && cp .env.example .env && pnpm install && pnpm dev
```

Set `PUBLIC_USE_LIVE_CONTRACT` in `apps/web/.env` (`false` for mock data). Auto-release also needs `CLAIM_SECRET_ENCRYPTION_KEY`, `PRIVATE_GEMINI_API_KEY` and `RELAYER_SECRET_KEY` in the relayer.

Tests: `cargo test` for contracts, `pnpm test` in `apps/relayer`.

### Payment path

`depositForBurnWithHook` on the EVM chain → Circle attestation → CctpForwarder on Stellar → `on_deposit(muxed_id, amount)` marks the invoice Funded.

### More reading

[Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/TECHNICAL-ROADMAP.md) · [CCTP](docs/PHASE-4.md) · [Demo yield](docs/YIELD-DEMO.md)
