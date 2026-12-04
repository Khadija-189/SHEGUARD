import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

/** Thrown when ENCRYPTION_KEY is missing or not a 32-byte base64 value. */
export class EncryptionNotConfiguredError extends Error {
  constructor(reason = 'ENCRYPTION_KEY is missing') {
    super(`encryption not configured: ${reason}. Generate one with: openssl rand -base64 32`);
    this.name = 'EncryptionNotConfiguredError';
  }
}

/** Thrown when ciphertext is malformed, tampered with, or decrypted with the wrong key/AAD. */
export class DecryptionError extends Error {
  constructor() {
    super('decryption failed');
    this.name = 'DecryptionError';
  }
}

// Argon2id = algorithm 2 in @node-rs/argon2 (const enum, so use the literal). OWASP-recommended params.
const ARGON2ID = 2;
const ARGON2_OPTIONS = { algorithm: ARGON2ID, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/** Returns false (never throws) for wrong passwords or malformed hashes. */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}

const FORMAT_V1 = 1;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function loadKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (!raw) throw new EncryptionNotConfiguredError();
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(raw)) throw new EncryptionNotConfiguredError('ENCRYPTION_KEY is not valid base64');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new EncryptionNotConfiguredError('ENCRYPTION_KEY must decode to 32 bytes');
  return key;
}

/** Output layout: version(1) || iv(12) || ciphertext || authTag(16). */
export function encryptField(plaintext: string, aad?: string): Buffer {
  const key = loadKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  if (aad !== undefined) cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([FORMAT_V1]), iv, ct, cipher.getAuthTag()]);
}

export function decryptField(data: Uint8Array, aad?: string): string {
  const key = loadKey();
  const buf = Buffer.from(data);
  if (buf.length < 1 + IV_LENGTH + TAG_LENGTH || buf[0] !== FORMAT_V1) throw new DecryptionError();
  try {
    const iv = buf.subarray(1, 1 + IV_LENGTH);
    const tag = buf.subarray(buf.length - TAG_LENGTH);
    const ct = buf.subarray(1 + IV_LENGTH, buf.length - TAG_LENGTH);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    if (aad !== undefined) decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  } catch {
    throw new DecryptionError();
  }
}

/**
 * Deterministic, unguessable token for `id` (HMAC-SHA256 keyed by ENCRYPTION_KEY, base64url). The same
 * input always yields the same token, so retried notifications reuse the link; only its hash is stored.
 * Without a configured key it falls back to a per-process random pepper (links then die on restart).
 */
let ephemeralPepper: Buffer | undefined;
export function deriveToken(purpose: string, id: string): string {
  let key: Buffer;
  try {
    key = loadKey();
  } catch {
    ephemeralPepper ??= Buffer.from(randomToken(32));
    key = ephemeralPepper;
  }
  return createHmac('sha256', key).update(`${purpose}:v1:${id}`).digest('base64url');
}

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/** Cryptographically random token, base64url-encoded. Default 32 bytes = 256 bits. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}
