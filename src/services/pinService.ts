import { getRecord, putRecord } from '../store/db';
import type { PinRecord } from '../types/pin';
import type { SosRecord } from '../types';

/** PBKDF2-SHA256 parameters (design: >= 100,000 iterations, 16-byte salt). */
export const PBKDF2_ITERATIONS = 100_000;
export const SALT_BYTES = 16;
const HASH_BITS = 256;

export type PinOutcome = 'normal' | 'duress' | 'invalid';
export type PinField = 'normalPin' | 'duressPin';
export type PinFieldError = 'pin_format' | 'pins_must_differ';
export type PinFieldErrors = Partial<Record<PinField | 'duressPin', PinFieldError>>;
export type SetPinsResult = { ok: true } | { ok: false; errors: PinFieldErrors };

/** A PIN is 4 to 8 ASCII digits (Req 17.1). */
export function isValidPinFormat(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin);
}

/** Accept iff both PINs are 4-8 digits and differ (Req 17.1). */
export function validatePins(normalPin: string, duressPin: string): PinFieldErrors {
  const errors: PinFieldErrors = {};
  if (!isValidPinFormat(normalPin)) errors.normalPin = 'pin_format';
  if (!isValidPinFormat(duressPin)) errors.duressPin = 'pin_format';
  if (!errors.normalPin && !errors.duressPin && normalPin === duressPin) {
    errors.duressPin = 'pins_must_differ';
  }
  return errors;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function derive(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto.subtle;
  const key = await subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/** Hash a PIN with a fresh random salt. Returns base64 salt and hash only. */
export async function hashPin(pin: string): Promise<{ salt: string; hash: string }> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(pin, salt);
  return { salt: toBase64(salt), hash: toBase64(hash) };
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** Check a PIN against a stored {salt, hash} pair. */
export async function verifyPinAgainst(
  pin: string,
  record: Pick<PinRecord, 'salt' | 'hash'>,
): Promise<boolean> {
  if (typeof pin !== 'string') return false;
  const computed = await derive(pin, fromBase64(record.salt));
  return constantTimeEqual(computed, fromBase64(record.hash));
}

/** Validate and store both PINs as salted PBKDF2 hashes only (Req 17.1, 17.2). */
export async function setPins(normalPin: string, duressPin: string): Promise<SetPinsResult> {
  const errors = validatePins(normalPin, duressPin);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const [normal, duress] = await Promise.all([hashPin(normalPin), hashPin(duressPin)]);
  await putRecord('pins', { kind: 'normal', ...normal });
  await putRecord('pins', { kind: 'duress', ...duress });
  return { ok: true };
}

/** True when both PIN records exist. */
export async function hasPins(): Promise<boolean> {
  const [n, d] = await Promise.all([getRecord('pins', 'normal'), getRecord('pins', 'duress')]);
  return Boolean(n && d);
}

/** Classify an entered PIN. Both records are always checked. Never logs the PIN. */
export async function verify(pin: string): Promise<PinOutcome> {
  const [n, d] = await Promise.all([getRecord('pins', 'normal'), getRecord('pins', 'duress')]);
  const [isNormal, isDuress] = await Promise.all([
    n ? verifyPinAgainst(pin, n) : Promise.resolve(false),
    d ? verifyPinAgainst(pin, d) : Promise.resolve(false),
  ]);
  if (isNormal) return 'normal';
  if (isDuress) return 'duress';
  return 'invalid';
}

export const DURESS_DEMO_MESSAGE =
  'TEST (discreet PIN demo): recorded on this device only. No alert was sent or delivered.';

/**
 * Record the discreet-PIN demo locally as a test-style SOS record (Req 17.4).
 * Stores on this device only: no recipients, no sync queue entry, no sending.
 */
export async function recordDuressDemo(): Promise<SosRecord> {
  const record: SosRecord = {
    id: globalThis.crypto?.randomUUID?.() ?? `d_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    createdAt: new Date().toISOString(),
    status: 'test',
    location: null,
    recipientContactIds: [],
    message: DURESS_DEMO_MESSAGE,
  };
  await putRecord('sosRecords', record);
  return record;
}
