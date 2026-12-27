import {Address} from '@stellar/stellar-sdk';

    /**
 * Union: MockYieldKey
 */
 export type MockYieldKey =
  /**
   * Share balance (1 share ≈ 1 principal unit at deposit; value grows via time).
   */
  { tag: "Balance"; values: readonly [string] } |
  /**
   * Principal deposited (USDC 7-dec) — basis for accrual.
   */
  { tag: "Principal"; values: readonly [string] } |
  /**
   * Ledger timestamp when principal was last increased (or position opened).
   */
  { tag: "DepositedAt"; values: readonly [string] };

/**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "NotInitialized" },
  2 : { message: "AlreadyInitialized" },
  3 : { message: "Unauthorized" },
  4 : { message: "InvoiceNotFound" },
  5 : { message: "InvalidStatus" },
  6 : { message: "InvalidAmount" },
  7 : { message: "InvalidSaveBps" },
  8 : { message: "ClaimSecretUsed" },
  9 : { message: "ClaimSecretMismatch" },
  10 : { message: "InsufficientBalance" },
  11 : { message: "Paused" },
  12 : { message: "MuxedCollision" },
  13 : { message: "AmountMismatch" },
  14 : { message: "AlreadyReleased" }
}

/**
 * Configuration stored in instance storage.
 */
export interface Config {
  admin: string;
  next_invoice_id: bigint;
  paused: boolean;
  usdc: string;
  yield_adapter: string;
}

/**
 * Primary invoice record.
 *
 * - `id` is a monotonic u64 assigned by the contract.
 * - `claim_hash` is the hash of the one-time claim secret (high-entropy).
 * - `save_bps` is the auto-save ratio in basis points (0–10_000).
 * - `muxed_id` is the 64-bit muxed identifier used to form the W-address.
 */
export interface Invoice {
  amount: bigint;
  claim_hash: Uint8Array;
  client: string;
  created_at: bigint;
  description: string;
  freelancer: string;
  funded_at: bigint | null;
  id: bigint;
  muxed_id: bigint;
  released_at: bigint | null;
  save_bps: number;
  status: InvoiceStatus;
}

/**
 * Lifecycle states of an invoice.
 * Locked: Created → Funded → Released | Cancelled
 * No partial funding in v1. Cancel only allowed while Created.
 */
 export type InvoiceStatus =
  { tag: "Created"; values: void } |
  { tag: "Funded"; values: void } |
  { tag: "Released"; values: void } |
  { tag: "Cancelled"; values: void };

/**
 * Snapshot of a yield position for a given invoice or global vault.
 */
export interface YieldPosition {
  accrued_estimate: bigint;
  adapter_id: number;
  principal: bigint;
  shares: bigint;
}

/**
 * Per-freelancer savings balance held in the yield position.
 */
export interface SavingsBalance {
  freelancer: string;
  last_updated: bigint;
  principal: bigint;
  shares: bigint;
}

/**
 * Result returned by create_invoice so the frontend can
 * build the payment link and show the claim secret once.
 */
export interface CreateInvoiceResult {
  claim_secret: Uint8Array;
  invoice_id: bigint;
  muxed_id: bigint;
}

/**
 * Storage key namespace.
 */
 export type DataKey =
  /**
   * Instance: global Config
   */
  { tag: "Config"; values: void } |
  /**
   * Persistent: Invoice by id
   */
  { tag: "Invoice"; values: readonly [bigint] } |
  /**
   * Persistent: claim_hash → invoice_id (to prevent reuse / for lookup)
   */
  { tag: "ClaimHash"; values: readonly [Uint8Array] } |
  /**
   * Persistent: freelancer savings balance
   */
  { tag: "Savings"; values: readonly [string] } |
  /**
   * Persistent: yield position tied to an invoice (while Funded)
   */
  { tag: "InvoiceYield"; values: readonly [bigint] } |
  /**
   * Persistent: muxed_id → invoice_id (deposit routing helper)
   */
  { tag: "MuxedToInvoice"; values: readonly [bigint] } |
  /**
   * Persistent: used secrets (to mark claim secrets as spent)
   */
  { tag: "UsedSecret"; values: readonly [Uint8Array] } |
  /**
   * Persistent: invoice id whose client has claimed releaser role
   */
  { tag: "ReleaserClaimed"; values: readonly [bigint] };
    
    