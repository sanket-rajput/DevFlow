import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export interface EncryptedBlob {
  ciphertext: Buffer;
  iv: Buffer;
  tag: Buffer;
}

export interface KeyringEntry {
  kid: string;
  key: Buffer;
}

export interface EncryptionKeyring {
  current: KeyringEntry;
  previous?: KeyringEntry;
}

/**
 * Parses a 32-byte encryption key encoded as either 64-character hex or standard base64.
 */
export function parseEncryptionKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (/^[a-f0-9]{64}$/i.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const asBase64 = Buffer.from(trimmed, 'base64');
  if (asBase64.length === 32) {
    return asBase64;
  }
  throw new Error(
    'CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex chars or 32-byte base64).',
  );
}

/**
 * Decrypts using the record's tagged key version first, then falls back to the alternate
 * keyring entry so zero-downtime AES-256-GCM rotation never locks out active tenants.
 */
export function decryptWithKeyring(
  ciphertext: Buffer,
  iv: Buffer,
  tag: Buffer,
  keyring: EncryptionKeyring,
  keyVersion?: string,
): { plaintext: string; usedKid: string; needsRotation: boolean } {
  const candidates: KeyringEntry[] = [];
  if (keyVersion && keyring.previous && keyring.previous.kid === keyVersion) {
    candidates.push(keyring.previous, keyring.current);
  } else {
    candidates.push(keyring.current);
    if (keyring.previous) {
      candidates.push(keyring.previous);
    }
  }

  let lastErr: unknown;
  for (const entry of candidates) {
    try {
      const plaintext = decryptSecret(ciphertext, iv, tag, entry.key);
      return {
        plaintext,
        usedKid: entry.kid,
        needsRotation: entry.kid !== keyring.current.kid,
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Failed to decrypt secret with configured keyring.');
}

/**
 * Encrypts sensitive credential JSON using AES-256-GCM with a fresh 96-bit IV.
 */
export function encryptSecret(plaintext: string, key: Buffer): EncryptedBlob {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM key must be 32 bytes.');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ciphertext, iv, tag };
}

/**
 * Decrypts AES-256-GCM encrypted credentials and verifies authentication tag integrity.
 */
export function decryptSecret(ciphertext: Buffer, iv: Buffer, tag: Buffer, key: Buffer): string {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM key must be 32 bytes.');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function computePkceS256Challenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export function verifyPkceS256(verifier: string, expectedChallenge: string): boolean {
  if (verifier.length < 43 || verifier.length > 128) {
    return false;
  }
  const computed = computePkceS256Challenge(verifier);
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(expectedChallenge.trim(), 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function safeTimingEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
