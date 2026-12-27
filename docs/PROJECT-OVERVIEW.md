# Amana — Project Overview

**Cross-Border Yield-Bearing Freelance Payroll & Escrow on Stellar**

**Version:** 0.2  
**Date:** 27 December 2026  
**Hackathon:** Stellar Hacks: Full Orbit 2026 (Deadline: 29 Dec 2026 UTC)  
**Status:** Core path live (CCTP + escrow + indexer). Phase C: demo yield + programmable milestones / AI release architecture locked.

---

## 1. Vision

Amana (Hausa/Arabic/Swahili for *trust, reliability, safekeeping*) is a non-custodial, cross-border freelance invoicing, escrow, and automated payroll dApp built on Stellar.

It solves the three compounding problems faced by freelancers in emerging markets (especially Nigeria and across Africa) when working with international clients:

1. **High fees & slow rails** — Traditional platforms charge 3–10% + punitive FX spreads and take 2–5 business days.
2. **Web3 friction** — Seed phrases, gas fees (XLM), and chain fragmentation block mainstream freelancers, while clients hold USDC on EVM chains.
3. **Idle capital** — Escrow funds sit at 0% yield for weeks; freelancers lack simple automated USD savings tools.

Amana delivers:

- One-click cross-chain payment from any major EVM chain
- Biometric (Passkey) onboarding with **zero seed phrases** and **zero XLM** required
- Productive escrow that earns yield while work is in progress
- **Programmable milestones** — deliverables agreed up front; freelancer marks complete; client reviews or a policy window elapses
- **AI deliverable verification** — model evaluates evidence (links, checklists); server guardrails can auto-release via the existing claim-secret path when the client opts in
- Automated auto-save splits into persistent USD yield balances
- Instant local off-ramp readiness via Stellar Anchors (SEP-24)

---

## 2. Core User Flow (Summary)

1. **Freelancer Onboarding**  
   Sign up with Face ID / Fingerprint → Smart Account created → ready in seconds.

2. **Invoice + Milestone Setup**  
   Set amount + auto-save ratio (e.g. 80% liquid / 20% savings).  
   Optionally define **milestones / deliverables**, a client review window, and (opt-in) auto-release limits.  
   Freelancer receives shareable payment link + one-time claim secret.

3. **Client Payment**  
   Client opens link, connects MetaMask / Coinbase Wallet (Base, Arbitrum, Ethereum, etc.), pays in one click.  
   Funds bridge via Circle CCTP → land in the invoice’s unique Muxed Contract Address on Stellar → `on_deposit` → **Funded**.

4. **Yield-Generating Escrow**  
   Principal is supplied through a `YieldAdapter` (demo: funded mock vault; production: DeFindex primary). Escrow can earn while the freelancer works.

5. **Deliver & Review**  
   Freelancer marks milestone(s) delivered (links / checklist).  
   Client accepts, rejects, or lets the agreed review window elapse.

6. **Release (Human or Policy)**  
   - **Manual:** client releases with Passkey claim or the claim secret.  
   - **Optional auto-release:** after the window, Gemini evaluates deliverable evidence (never sees the secret); server guardrails decide; if they pass, the relayer calls permissionless `release_with_secret`.  
   Contract redeems yield → splits by save ratio → liquid USDC to the freelancer’s Passkey wallet + savings portion stays yielding.

7. **Withdraw & Off-Ramp**  
   Freelancer withdraws savings on demand and can cash out to NGN via Stellar Anchors.

---

## 3. Key Differentiators (“Edges”)

| Edge | Description |
|------|-------------|
| **Productive Escrow + Auto-Savings** | Locked funds can earn yield while work is in progress. Freelancers automate wealth-building via customizable liquid / savings splits on release. |
| **Programmable Milestones + AI Verification** | Deliverables are first-class: freelancer submits, client reviews, or a timed policy window runs. **AI deliverable verification** (Gemini) scores evidence; the server applies hard guardrails and may auto-release via the existing claim-secret path—without the model ever holding keys or secrets. *Hackathon scope is a minimal vertical slice (milestones + evaluate + opt-in auto-release); deeper integrations (e.g. GitHub PR webhooks, richer evidence pipelines) are post-hackathon.* |
| **Single-Contract Infinite Invoicing** | One unified Soroban contract + Muxed Contract Addresses (`W…`) give every invoice a unique deposit surface without deploying new contracts. |
| **True Gasless + Seedless UX** | Passkey Smart Accounts + fee sponsorship. Freelancers never touch XLM or seed phrases. |
| **Native Cross-Chain** | Circle CCTP + CctpForwarder for seamless EVM → Stellar USDC movement. |

---

## 4. Architecture Summary

### Logical Layers

```
Client Layer (SvelteKit)
  ├── Freelancer Dashboard (Passkey auth)
  ├── Invoice Creator + Auto-Save + Milestone setup
  ├── Payment Link / Checkout (EVM wallet) + Settlement status
  ├── Milestone submit / client review + AI recommendation card
  └── Yield + Savings views

Application / Orchestration
  ├── Stellar SDK + Smart Account Kit
  ├── CCTP helpers + async claimer status
  ├── Relayer (indexer, CCTP claimer, release_with_secret, auto-release worker)
  ├── Gemini release-assist (structured JSON only; no secrets in prompts)
  └── OpenZeppelin Relayer / Channels (gas sponsorship)

Smart Contract Layer — AmanaCore (single Soroban contract)
  ├── Invoice registry + state machine
  ├── Muxed deposit routing
  ├── Yield router (adapter pattern: mock vault demo → DeFindex production)
  ├── Auto-save split + freelancer savings balances
  └── Release (secret | Passkey claim) / withdraw logic

External Protocols
  ├── Yield: MockYieldVault (demo) / DeFindex primary / Blend fallback
  ├── Stellar Asset Contract (USDC)
  ├── Circle CCTP + CctpForwarder
  ├── Passkey Smart Accounts (OpenZeppelin)
  ├── Google Gemini (deliverable evaluation only)
  └── Stellar Anchors (SEP-24) for NGN off-ramp
```

### Locked Technical Decisions

| Area | Decision |
|------|----------|
| **Invoice States** | `Created` → `Funded` → `Released` / `Cancelled` (no partial funding in v1) |
| **Who can release** | **Client path:** Passkey claim **or** one-time claim secret. **Optional policy path:** opt-in auto-release after review window via server-held encrypted secret + AI evaluation + hard guardrails (same on-chain `release_with_secret`). |
| **Cancel after Funded** | Disabled in v1 |
| **Deposit routing** | Muxed Contract Address (`W…`) per invoice + explicit `on_deposit` |
| **CCTP path** | Always via CctpForwarder; final recipient = W-address in hook data |
| **Yield (demo)** | Funded MockYieldVault behind `YieldAdapter` (Circle USDC–compatible) |
| **Yield (production)** | DeFindex USDC vault primary; Blend fallback |
| **Abstraction** | `YieldAdapter` trait (supply / redeem / balance) |
| **Milestones + AI** | Product feature: programmable deliverables + Gemini verification; minimal vertical slice for hackathon, deepen post-hackathon |
| **Passkey stack** | **Smart Account Kit** (OpenZeppelin audited contracts) |
| **Gas sponsorship** | OpenZeppelin Relayer + Channels plugin |
| **Auth model** | Freelancer = Passkey Smart Account; Client release via dual path |

---

## 5. Technology Stack

| Layer | Choice |
|-------|--------|
| Smart Contracts | Rust + Soroban SDK |
| Frontend | SvelteKit + TypeScript |
| Smart Wallets / Auth | Smart Account Kit (OpenZeppelin) |
| Fee Sponsorship | OpenZeppelin Relayer + Channels |
| Cross-Chain | Circle CCTP + CctpForwarder |
| Yield | DeFindex (primary), Blend (secondary) |
| Indexing / Relayer | Lightweight custom + optional Mercury |
| Local Off-Ramp | Stellar Anchors (SEP-24) |
| Package Manager / Tooling | pnpm, stellar-cli, etc. |

---

## 6. Hackathon Alignment

Amana directly addresses multiple official Stellar Full Orbit 2026 capabilities in one cohesive product:

- Deposit from any chain (Circle CCTP)
- No seed phrase, no fees (Passkey Smart Accounts + fee sponsorship)
- Yield router (automated escrow & savings via DeFindex/Blend)
- One contract, many deposit addresses (Muxed Contract Addresses)

**Submission requirements readiness:** Public open-source repo, testnet/mainnet deployment, clear run instructions, demo video.

---

## 7. Suggested Repository Structure

```
amana/
├── contracts/
│   ├── amana-core/          # Single main Soroban contract
│   └── yield-adapters/      # DeFindex + Blend adapters (or mocks)
├── packages/
│   ├── sdk/                 # TypeScript client SDK
│   └── cctp-helpers/        # EVM burn + Stellar receive helpers
├── apps/
│   ├── web/                 # SvelteKit frontend
│   └── relayer/             # Optional deposit claimer / OZ Relayer proxy
├── docs/
│   ├── PROJECT-OVERVIEW.md  # This file
│   ├── SDLC.md
│   ├── ARCHITECTURE.md
│   └── HACKATHON.md
└── ...
```

---

## 8. Current Status & Next Steps

**Completed (Architecture Phase):**
- Exact Invoice state machine + authorization matrix
- Muxed / deposit routing design
- Yield adapter choice
- Passkey stack + gas sponsorship plan

**Immediate Next:**
- Phase 2 — Minimal Viable Contract (Rust skeletons, storage layout, core functions)
- Frontend scaffolding + Passkey onboarding flow
- CCTP payment link path
- Testnet deployment + demo script

---

## 9. Team & Contact

Project designed and architected for Stellar Hacks: Full Orbit 2026.  
All core decisions frozen as of 18 December 2026.

---

*Amana — Trust, made productive.*
