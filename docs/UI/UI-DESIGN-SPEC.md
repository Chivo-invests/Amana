# Amana — UI Design Specification (LLM-Ready)

**Project:** Amana — Cross-Border Yield-Bearing Freelance Payroll & Escrow  
**Document Type:** Complete UI / UX Design Specification for LLM-assisted design & implementation  
**Version:** 1.1  
**Date:** 18 December 2026  
**Audience:** Designers, frontend engineers, and LLMs generating UI, mockups, or code

This document is the single source of truth for the visual design, information architecture, component inventory, interaction patterns, and content rules of the Amana web application. Any UI generation, Figma recreation, or SvelteKit implementation must follow this specification exactly unless explicitly overridden.

### What changed in v1.1

- **Typeface:** the UI now uses **Outfit**, the closest available typeface to the lettering of the locked Amana logo, in place of Inter. This applies to every text style in the product (Section 2.2).
- **Brand mark:** the locked "Layer A" logo (see LOGO-SPEC) is now referenced in the brand context (Section 1.4). It replaces the shield-check placeholder.
- **Type tuning:** letter-spacing values were relaxed for the geometric letterforms, and font-loading rules were added for low-bandwidth users.
- Everything else (colour, spacing, components, flows) is unchanged from v1.0.

---

## 1. Product & Brand Context

### 1.1 Product Summary
Amana is a non-custodial freelance invoicing + escrow + auto-savings dApp on Stellar.  
Primary users are African freelancers (especially Nigeria) receiving payments from international clients.  
Core promise: **Trust made productive** — fast, low-cost, seedless, yield-bearing payments.

### 1.2 Brand Personality
- **Trustworthy & reliable** (primary)
- Professional and calm (fintech-grade, not speculative crypto)
- Modern and African-rooted without being folkloric or cliché
- Optimistic but grounded
- Inclusive and accessible

**Tone of voice:** Clear, respectful, confident, slightly warm. Avoid hype, jargon overload, or “degen” language. Prefer plain language (“Your money is earning while you work”) over pure crypto terms when possible.

### 1.3 Design Keywords
Trust · Clarity · Calm confidence · Productive capital · Seedless simplicity · Cross-border ease

### 1.4 Brand Mark and Typeface
The locked logo is the "Layer A" mark (three stacked layers forming an A with an arch in the base) with the lowercase wordmark `amana`. Files and usage rules are in LOGO-SPEC. The wordmark is custom-drawn lettering: geometric, with circular bowls, single-storey "a" and even, rounded-geometry strokes. The product typeface (Section 2.2) is chosen to echo that lettering, so the logo and the UI read as one voice. The wordmark itself is never retyped; it is always used from the logo files.

---

## 2. Design System Foundations

### 2.1 Color Palette

#### Primary
| Token | Hex | Usage |
|-------|-----|-------|
| `primary-600` | `#0F766E` | Main actions, key links, focus rings (deep teal) |
| `primary-500` | `#14B8A6` | Hover / secondary emphasis |
| `primary-50` | `#F0FDFA` | Soft backgrounds, selected states |
| `primary-900` | `#134E4A` | High-emphasis text on light |

#### Neutral
| Token | Hex | Usage |
|-------|-----|-------|
| `neutral-950` | `#0A0A0A` | Primary text |
| `neutral-700` | `#404040` | Secondary text |
| `neutral-500` | `#737373` | Tertiary / labels |
| `neutral-300` | `#D4D4D4` | Borders, dividers |
| `neutral-100` | `#F5F5F5` | Subtle backgrounds |
| `neutral-50` | `#FAFAFA` | Page background |
| `white` | `#FFFFFF` | Cards, surfaces |

#### Semantic
| Token | Hex | Usage |
|-------|-----|-------|
| `success-600` | `#16A34A` | Funded, Released, positive yield |
| `warning-500` | `#EAB308` | Pending / attention |
| `error-600` | `#DC2626` | Errors, cancelled, destructive |
| `info-500` | `#3B82F6` | Informational |

#### Yield / Money Accent
| Token | Hex | Usage |
|-------|-----|-------|
| `yield-500` | `#10B981` | Accrued yield amounts, savings highlights |
| `money-bg` | `#ECFDF5` | Soft green background for balances |

**Rules:**
- Primary teal is the only strong brand color.
- Never use pure black for large areas; prefer `neutral-950` for text only.
- Yield numbers always use `yield-500` or darker green.
- Dark mode is **not required** for v1 (light-only is acceptable).

### 2.2 Typography

**Typeface: Outfit** (open-source, SIL Open Font License). It is the single typeface for the whole product: headings, body, labels, buttons, inputs, navigation and money. There is no second family.

**Font Stack (preferred order):**
1. `Outfit`
2. `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`

| Role | Size | Weight | Line Height | Letter Spacing |
|------|------|--------|-------------|----------------|
| Display / Hero | 36–48 px | 700 | 1.15 | -0.01em |
| H1 | 30 px | 700 | 1.2 | -0.01em |
| H2 | 24 px | 600 | 1.25 | -0.005em |
| H3 | 20 px | 600 | 1.3 | normal |
| Body | 16 px | 400 | 1.5 | normal |
| Body Small | 14 px | 400 | 1.45 | normal |
| Label / Caption | 13 px | 500 | 1.4 | 0.01em |
| Numeric (balances) | 16–28 px | 600 (tabular) | 1.2 | normal |

**Rules:**
- Use tabular numbers (`font-variant-numeric: tabular-nums`) for all money amounts.
- Headings never exceed 2 lines on mobile.
- Maximum content width for reading: 680–720 px.
- Display and H1 use weight 700 so they sit at the same visual weight as the wordmark in the logo.
- Body copy stays at 16 px minimum. Never set running text below 14 px.

**Font loading (low-bandwidth users):**
- Self-host the font; do not load it from a third-party font service at runtime.
- Ship only the weights in the table (400, 500, 600, 700) and only Latin characters, as WOFF2.
- Use `font-display: swap` so text is readable immediately in the system fallback and settles into Outfit when loaded. Layout must not jump noticeably when the swap happens.

**Verify before locking (needs a quick check in the real font file):**
1. Outfit's digits must have a tabular-figures feature, so columns of money line up. If they do not, tell the Design Lead before any money screen is built.
2. Set the Dashboard and Create Invoice screens once in Outfit at 375 px and confirm body text, labels and money are comfortably legible. Outfit has a single-storey "a", which is a little slower to read in long paragraphs than a double-storey "a", so check paragraph-length copy such as the Landing page and error messages.

### 2.3 Spacing Scale
Use a consistent 4 px base:

`4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80 · 96`

Common patterns:
- Card padding: 20–24 px
- Section gaps: 32–48 px
- Form field gaps: 16–20 px
- Button height: 44–48 px (touch-friendly)

### 2.4 Border Radius
| Element | Radius |
|---------|--------|
| Buttons, inputs | 10–12 px |
| Cards | 16 px |
| Modals / sheets | 20 px |
| Avatars / small chips | 9999 px (full) |
| Large feature cards | 20–24 px |

### 2.5 Elevation / Shadows
- Soft card shadow: `0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)`
- Elevated (modals, dropdowns): `0 10px 25px rgba(0,0,0,0.08)`
- Avoid heavy drop shadows; prefer subtle depth.

### 2.6 Icons
- Style: Simple, outlined or lightly filled, 1.5–2 px stroke
- Library preference: Lucide or Heroicons (consistent set)
- Size: 20 px default, 16 px compact, 24 px feature
- Color: inherit text color or `neutral-500` for secondary

---

## 3. Information Architecture & User Roles

### 3.1 Primary Roles
1. **Freelancer** (main user) — creates invoices, manages savings, views yield, withdraws.
2. **Client** (secondary) — opens payment link, pays from EVM wallet, releases milestone.
3. **Guest / Unauthenticated** — lands on marketing / entry points.

### 3.2 Top-Level Navigation (Freelancer Authenticated)

```
Amana
├── Dashboard (home)
├── Invoices
│   ├── All Invoices
│   ├── Create Invoice
│   └── Invoice Detail
├── Savings
├── Activity / History
└── Settings / Profile
```

Mobile: Bottom tab bar with 4–5 items (Dashboard, Invoices, Savings, Activity, More).

### 3.3 Key User Flows (Must Support)

**Freelancer**
1. Onboarding (Passkey create / connect)
2. Create Invoice (amount + save ratio + optional description)
3. Share payment link / claim secret
4. View invoice status + accrued yield estimate
5. Receive release notification / see funds arrive
6. View & withdraw savings
7. Off-ramp readiness (future)

**Client**
1. Open payment link
2. Connect EVM wallet (MetaMask / Coinbase / WalletConnect)
3. Confirm & pay (CCTP flow)
4. Later: Release milestone (Passkey claim or enter claim secret)

---

## 4. Screen Inventory & Layout Specs

### 4.1 Global Layout Patterns

**Authenticated App Shell**
- Left sidebar (desktop ≥1024 px): logo, nav items, user avatar at bottom
- Top bar (optional): page title + primary action button
- Main content: max-width 1120–1200 px, centered, generous padding
- Mobile: bottom navigation + hamburger or “More” sheet

**Marketing / Unauthenticated**
- Full-width hero, then feature sections, then CTA
- Clean, minimal header with “Sign in with Passkey”

### 4.2 Screen-by-Screen Specification

#### A. Landing / Marketing Page
**Goal:** Convert visitor → Passkey signup in < 30 seconds of understanding.

**Structure:**
1. Hero
   - Headline: “Get paid across borders. Earn while you work.”
   - Subhead: short explanation of productive escrow + seedless experience
   - Primary CTA: “Start with Passkey” (Face ID / Fingerprint icon)
   - Secondary: “View demo” or “How it works”
2. Problem → Solution (3-column or horizontal scroll on mobile)
3. How it works (4 numbered steps with simple illustrations)
4. Key benefits (yield, no seed phrase, one-click client payment, auto-save)
5. Final CTA band
6. Footer (minimal)

**Visual:** Soft teal accents, clean illustrations (abstract money flow, biometric, globe), no cluttered crypto graphics. Headlines in Outfit 700 so the page echoes the logo lettering.

#### B. Onboarding / Passkey Auth
**Screens:**
- Welcome + “Create account with Passkey”
- Biometric prompt (native browser UI)
- Success → redirect to Dashboard with empty state

**Empty state message:** “You’re ready. Create your first invoice.”

#### C. Dashboard (Freelancer Home)
**Layout (desktop):**
- Top row: 3–4 summary cards
  - Total liquid balance
  - Total savings (with yield badge)
  - Active invoices count / value
  - Estimated yield this period (optional)
- Middle: Recent invoices (table or card list) + “Create Invoice” button
- Bottom or side: Savings snapshot + quick withdraw CTA

**Mobile:** Stack cards vertically, recent invoices as horizontal cards or list.

**Empty state:** Friendly illustration + “Create your first invoice” primary button.

#### D. Create Invoice
**Form fields (in order):**
1. Amount (USDC) — large numeric input, currency selector locked to USDC
2. Auto-Save Split — slider or segmented control (0–100%, default 20%)
   - Live preview: “You receive $800 liquid · $200 goes to savings”
3. Description / Milestone title (optional, 80 char max)
4. Optional client note / label
5. Advanced (collapsed): deadline, etc. (v1 can hide)

**Primary action:** “Create Invoice” → success screen showing:
- Invoice ID
- Payment link (copy button)
- Claim secret (copy + warning: “Share only with your client”)
- QR code for payment link (nice-to-have)

#### E. Invoice List
- Filters: All / Created / Funded / Released / Cancelled
- Search by ID or description
- Each row/card shows: amount, status badge, save ratio, created date, accrued yield (if Funded)
- Click → Invoice Detail

#### F. Invoice Detail
**Sections:**
- Status header with colored badge + last update time
- Amount + save ratio breakdown
- Yield accrued (if Funded) with subtle animation or live feel
- Payment link + claim secret (revealable, copyable)
- Timeline / activity log (Created → Funded → Released)
- Actions depending on status:
  - Created: Cancel, Copy link, Share
  - Funded: Waiting for client release (read-only for freelancer)
  - Released: View savings contribution, etc.

#### G. Savings
- Large balance display (principal + yield)
- “Lifetime earnings” line
- Withdraw form (amount input + “Withdraw to wallet”)
- Transaction history of savings movements
- Short educational text: “Your savings stay in a yield vault until you withdraw.”

#### H. Client Payment Page (Public Link)
**URL pattern:** `/pay/[invoice_id]` or similar

**States:**
1. Loading / fetching invoice
2. Valid invoice (Created or Funded)
   - Amount due
   - Freelancer display name or ID
   - “Pay with USDC” → connect wallet flow
   - Network selector (Base, Arbitrum, Ethereum…)
   - Confirm payment button
3. Already Funded / Released → friendly “This invoice has already been paid” state
4. Error / invalid / cancelled

**Post-payment:** Clear success screen + optional “You can now release the milestone when work is done”.

#### I. Client Release Flow
- If client has Passkey: “Claim as releaser” → then “Release funds”
- If using secret: simple form “Enter claim secret” → Release
- Success confirmation with amount released + split summary

#### J. Settings / Profile
- Linked Passkey info (device name if available)
- Preferred display currency / language (future)
- Notification preferences (future)
- Export / disconnect

---

## 5. Component Inventory

### 5.1 Core Components (must exist)

| Component | Description | Key Variants / Props |
|-----------|-------------|----------------------|
| `Button` | Primary, secondary, ghost, destructive | size: sm/md/lg, loading, icon |
| `Input` | Text, number (money), password-style for secrets | error, helper text, prefix/suffix |
| `Select` / `NetworkSelector` | EVM networks | |
| `Slider` / `SaveRatioControl` | 0–100% with live split preview | |
| `Badge` / `StatusBadge` | Created / Funded / Released / Cancelled | color-coded |
| `Card` | Elevated surface | padding variants |
| `StatCard` | Dashboard metric | label, value, trend, icon |
| `InvoiceCard` / `InvoiceRow` | List item | responsive (card on mobile, row on desktop) |
| `CopyButton` | One-click copy with “Copied!” feedback | |
| `AddressDisplay` | Truncated C… / W… / 0x… with copy | |
| `YieldBadge` | Small green pill “+X.XX USDC earned” | |
| `EmptyState` | Illustration + title + description + CTA | |
| `Modal` / `Sheet` | Confirmations, secret reveal, mobile menus | |
| `Toast` / `Notification` | Success, error, info | |
| `Timeline` | Vertical status history | |
| `Progress` / skeleton loaders | Loading states | |
| `Avatar` | Passkey / user | |
| `Tabs` | Invoice filters, etc. | |

### 5.2 Status Badge Colors
- **Created** → neutral / blue-gray
- **Funded** → teal / primary
- **Released** → green (success)
- **Cancelled** → red / neutral

### 5.3 Money Display Rules
- Always show 2–4 decimal places for USDC (configurable, default 2 for UI, full precision on demand)
- Use `+` prefix and green for accrued yield
- Large balances: 28–36 px, medium weight
- Never show raw stroops or 7-decimal unless in advanced/debug view

---

## 6. Interaction & Motion Principles

- **Prefer calm over flashy.** Micro-interactions should feel precise, not playful.
- Button press: subtle scale or opacity
- Status change: gentle fade + color transition (200–300 ms)
- Toast: slide in from top or bottom, auto-dismiss 4–5 s
- Page transitions: minimal (fade or none)
- Loading: skeleton screens preferred over spinners for content areas
- Success moments (invoice created, payment received, release): brief celebratory but restrained feedback (checkmark + soft color)

**Accessibility minimum:**
- All interactive elements ≥ 44×44 px touch target
- Focus visible (teal ring)
- Color contrast ≥ 4.5:1 for text
- Form errors announced and associated with fields
- Keyboard navigable

---

## 7. Content & Microcopy Guidelines

### 7.1 Preferred Phrases
- “Sign in with Passkey” / “Continue with Face ID / Fingerprint”
- “Create invoice”
- “Your money is earning while you work”
- “Auto-save” / “Savings portion”
- “Release milestone”
- “Payment link” (not “deposit address” for clients)
- “Claim secret” (with clear warning)

### 7.2 Avoid
- “Connect wallet” as the first thing freelancers see (they use Passkey)
- Heavy jargon: “Soroban”, “muxed”, “bToken”, “CCTP” in primary UI (ok in tooltips or advanced)
- Hype: “To the moon”, “ape in”, “degen”, etc.
- Guilt or fear-based copy

### 7.3 Error Messages
Be specific and actionable:
- “Invoice not found or already cancelled”
- “Not enough free balance to credit this invoice”
- “Claim secret is invalid or already used”
- “Payment is being processed — this can take a minute”

---

## 8. Responsive Breakpoints

| Breakpoint | Width | Behavior |
|------------|-------|----------|
| Mobile | < 640 px | Bottom nav, stacked cards, full-width forms |
| Tablet | 640–1023 px | Adaptive, possibly collapsible sidebar |
| Desktop | ≥ 1024 px | Persistent left sidebar, multi-column dashboard |
| Wide | ≥ 1280 px | Comfortable max-width content |

---

## 9. Empty, Loading & Error States (Mandatory)

Every major view must define:
1. **Loading** — skeleton or subtle spinner
2. **Empty** — illustration + helpful title + primary CTA
3. **Error** — clear message + retry or support action
4. **Success** — confirmation with next-step guidance

---

## 10. Design Tokens Summary (for implementation)

```css
:root {
  --color-primary-600: #0F766E;
  --color-primary-500: #14B8A6;
  --color-primary-50: #F0FDFA;
  --color-neutral-950: #0A0A0A;
  --color-neutral-700: #404040;
  --color-neutral-500: #737373;
  --color-neutral-300: #D4D4D4;
  --color-neutral-100: #F5F5F5;
  --color-neutral-50: #FAFAFA;
  --color-success-600: #16A34A;
  --color-yield-500: #10B981;
  --color-error-600: #DC2626;
  --radius-btn: 12px;
  --radius-card: 16px;
  --shadow-card: 0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04);
  --font-sans: Outfit, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
```

---

## 11. Priority Order for Design / Implementation

1. **P0 (Hackathon critical)**
   - Passkey onboarding
   - Dashboard (basic)
   - Create Invoice flow + success (link + secret)
   - Invoice Detail
   - Client Payment page
   - Basic Savings view

2. **P1**
   - Invoice list + filters
   - Client release flow
   - Polish empty/loading/error states
   - Mobile bottom navigation

3. **P2**
   - Activity history
   - Advanced settings
   - Marketing landing page polish
   - Dark mode (optional)

---

## 12. LLM Generation Instructions

When generating UI from this document:

1. Always respect the color tokens, typography scale, and spacing system.
2. Prefer calm, professional fintech aesthetics over crypto-native maximalism.
3. Every money amount must use tabular numbers and the yield/success green treatment where appropriate.
4. Include realistic empty, loading, and error states.
5. Mobile-first: design the mobile layout first, then expand to desktop.
6. Use the exact status names and badge colors defined above.
7. Primary CTA for freelancers is always Passkey-based, never “Connect Wallet” as the main path.
8. Payment link pages must feel trustworthy and simple for non-crypto clients.
9. Do not invent new primary colors or radical layout departures without explicit instruction.
10. Output should be production-ready Svelte/HTML/CSS or high-fidelity description suitable for Figma recreation.
11. Use **Outfit** for all text. Never use Inter or any second typeface, and never retype the logo wordmark in a font: use the logo files.

---

**End of UI Design Specification**

*This document is sufficient for an LLM or design team to produce a coherent, on-brand, complete interface for Amana without additional clarification on visual or structural decisions.*
