import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { config } from '../config.js';

const ALGO = 'aes-256-gcm';
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_ID = 'v1';

function loadKey(): Buffer {
  const raw = config.CLAIM_SECRET_ENCRYPTION_KEY;
  if (!raw) throw new Error('CLAIM_SECRET_ENCRYPTION_KEY not set');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('CLAIM_SECRET_ENCRYPTION_KEY must decode to 32 bytes');
  }
  return key;
}

export function isClaimSecretCryptoConfigured(): boolean {
  try {
    loadKey();
    return true;
  } catch {
    return false;
  }
}

/** Encrypt 64-hex claim secret. Returns base64 ciphertext + nonce + keyId. */
export function encryptClaimSecret(secretHex: string): {
  ciphertext: string;
  nonce: string;
  keyId: string;
} {
  const hex = secretHex.trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw Object.assign(new Error('invalid_secret_format'), { status: 400 });
  }

  const key = loadKey();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, key, iv);

  const plaintext = Buffer.from(hex, 'utf8'); // store hex string form for release path
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  // ciphertext || tag
  const packed = Buffer.concat([enc, tag]);

  return {
    ciphertext: packed.toString('base64'),
    nonce: iv.toString('base64'),
    keyId: KEY_ID,
  };
}

/** Decrypt to 64-hex string. For worker use only — never put in HTTP responses. */
export function decryptClaimSecret(params: {
  ciphertext: string;
  nonce: string;
  keyId: string;
}): string {
  if (params.keyId !== KEY_ID) {
    throw new Error(`unsupported keyId: ${params.keyId}`);
  }
  const key = loadKey();
  const iv = Buffer.from(params.nonce, 'base64');
  const packed = Buffer.from(params.ciphertext, 'base64');
  if (packed.length <= TAG_LEN) throw new Error('ciphertext too short');

  const tag = packed.subarray(packed.length - TAG_LEN);
  const data = packed.subarray(0, packed.length - TAG_LEN);

  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]);
  const hex = plain.toString('utf8');
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('decrypted payload is not a valid claim secret');
  }
  return hex;
}