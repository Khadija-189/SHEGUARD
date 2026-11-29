// @vitest-environment node
import { randomBytes } from 'node:crypto';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DecryptionError,
  EncryptionNotConfiguredError,
  decryptField,
  encryptField,
  hashPassword,
  randomToken,
  sha256Hex,
  verifyPassword,
} from './crypto.js';

const KEY_A = randomBytes(32).toString('base64');
const KEY_B = randomBytes(32).toString('base64');
const original = process.env.ENCRYPTION_KEY;

beforeEach(() => {
  process.env.ENCRYPTION_KEY = KEY_A;
});
afterEach(() => {
  if (original === undefined) delete process.env.ENCRYPTION_KEY;
  else process.env.ENCRYPTION_KEY = original;
});

describe('encryptField / decryptField', () => {
  it('round-trips arbitrary strings with and without AAD', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), fc.option(fc.string(), { nil: undefined }), (text, aad) => {
        const buf = encryptField(text, aad);
        expect(buf[0]).toBe(1);
        expect(decryptField(buf, aad)).toBe(text);
      }),
      { numRuns: 100 },
    );
  });

  it('produces unique ciphertext per call', () => {
    const a = encryptField('same');
    const b = encryptField('same');
    expect(a.equals(b)).toBe(false);
  });

  it('detects tampering of any byte', () => {
    const buf = encryptField('secret note');
    for (let i = 0; i < buf.length; i++) {
      const copy = Buffer.from(buf);
      copy[i] = (copy[i] ?? 0) ^ 0x01;
      expect(() => decryptField(copy)).toThrow(DecryptionError);
    }
  });

  it('rejects truncated data', () => {
    expect(() => decryptField(Buffer.alloc(5))).toThrow(DecryptionError);
  });

  it('fails with the wrong key', () => {
    const buf = encryptField('secret');
    process.env.ENCRYPTION_KEY = KEY_B;
    expect(() => decryptField(buf)).toThrow(DecryptionError);
  });

  it('fails with the wrong or missing AAD', () => {
    const buf = encryptField('secret', 'user:1');
    expect(() => decryptField(buf, 'user:2')).toThrow(DecryptionError);
    expect(() => decryptField(buf)).toThrow(DecryptionError);
  });

  it('throws a clear error when the key is missing or invalid', () => {
    delete process.env.ENCRYPTION_KEY;
    expect(() => encryptField('x')).toThrow(EncryptionNotConfiguredError);
    expect(() => encryptField('x')).toThrow(/encryption not configured/);
    process.env.ENCRYPTION_KEY = Buffer.alloc(16).toString('base64');
    expect(() => encryptField('x')).toThrow(/32 bytes/);
    process.env.ENCRYPTION_KEY = 'not base64 !!';
    expect(() => encryptField('x')).toThrow(EncryptionNotConfiguredError);
  });
});

describe('passwords', () => {
  it('hashes with Argon2id and verifies true/false', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h.startsWith('$argon2id$')).toBe(true);
    expect(h).not.toContain('correct horse');
    expect(await verifyPassword(h, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(h, 'wrong password')).toBe(false);
  });

  it('returns false for a malformed hash', async () => {
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });
});

describe('sha256Hex / randomToken', () => {
  it('matches a known SHA-256 vector', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('generates distinct url-safe tokens of the requested entropy', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
    expect(Buffer.from(randomToken(16), 'base64url').length).toBe(16);
  });
});
