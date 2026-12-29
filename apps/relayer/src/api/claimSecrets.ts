import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { schema } from '../db/client.js';
import {
  encryptClaimSecret,
  decryptClaimSecret,
  isClaimSecretCryptoConfigured,
} from '../crypto/claimSecret.js';
import { logger } from '../logger.js';

export { isClaimSecretCryptoConfigured };

/**
 * Store encrypted claim secret for an invoice (opt-in only).
 * Idempotent if same invoice already has an unused row (refuse overwrite of used).
 * NEVER log secretHex.
 */
export async function storeClaimSecret(
  db: Db,
  invoiceId: string,
  secretHex: string
): Promise<{ ok: true; stored: boolean; deduped?: boolean }> {
  if (!isClaimSecretCryptoConfigured()) {
    throw Object.assign(new Error('claim_secret_crypto_not_configured'), { status: 503 });
  }

  const id = BigInt(invoiceId);

  const [inv] = await db
    .select({
      id: schema.invoices.id,
      status: schema.invoices.status,
      autoReleaseEnabled: schema.invoices.autoReleaseEnabled,
    })
    .from(schema.invoices)
    .where(eq(schema.invoices.id, id))
    .limit(1);

  if (!inv) {
    throw Object.assign(new Error('invoice_not_found'), { status: 404 });
  }
  if (inv.status === 'Released' || inv.status === 'Cancelled') {
    throw Object.assign(new Error('invoice_closed'), { status: 409 });
  }
  // Prefer opt-in flag; still allow store if client is enabling policy in same flow
  // and row is not yet updated — caller should set policy first when possible.

  const [existing] = await db
    .select()
    .from(schema.claimSecrets)
    .where(eq(schema.claimSecrets.invoiceId, id))
    .limit(1);

  if (existing) {
    if (existing.usedAt) {
      throw Object.assign(new Error('secret_already_used'), { status: 409 });
    }
    // Idempotent: already stored unused
    return { ok: true, stored: true, deduped: true };
  }

  const { ciphertext, nonce, keyId } = encryptClaimSecret(secretHex);

  await db.insert(schema.claimSecrets).values({
    invoiceId: id,
    ciphertext,
    nonce,
    keyId,
    createdAt: new Date(),
    usedAt: null,
  });

  // Do not log ciphertext/nonce in production if avoidable; never secretHex
  logger.info({ invoiceId }, 'claim secret stored (encrypted)');

  return { ok: true, stored: true };
}

/**
 * Decrypt for auto-release worker only.
 * Returns null if missing or already used.
 */
export async function getDecryptedClaimSecret(
  db: Db,
  invoiceId: string
): Promise<string | null> {
  const id = BigInt(invoiceId);
  const [row] = await db
    .select()
    .from(schema.claimSecrets)
    .where(eq(schema.claimSecrets.invoiceId, id))
    .limit(1);

  if (!row || row.usedAt) return null;

  return decryptClaimSecret({
    ciphertext: row.ciphertext,
    nonce: row.nonce,
    keyId: row.keyId,
  });
}

export async function markClaimSecretUsed(db: Db, invoiceId: string): Promise<void> {
  const id = BigInt(invoiceId);
  await db
    .update(schema.claimSecrets)
    .set({ usedAt: new Date() })
    .where(eq(schema.claimSecrets.invoiceId, id));
}

/** Safe metadata for health / debugging — no secret material */
export async function claimSecretMeta(db: Db, invoiceId: string) {
  const id = BigInt(invoiceId);
  const [row] = await db
    .select({
      invoiceId: schema.claimSecrets.invoiceId,
      keyId: schema.claimSecrets.keyId,
      createdAt: schema.claimSecrets.createdAt,
      usedAt: schema.claimSecrets.usedAt,
    })
    .from(schema.claimSecrets)
    .where(eq(schema.claimSecrets.invoiceId, id))
    .limit(1);

  if (!row) return null;
  return {
    hasSecret: true,
    used: Boolean(row.usedAt),
    keyId: row.keyId,
    createdAt: row.createdAt?.toISOString(),
    usedAt: row.usedAt?.toISOString() ?? null,
  };
}