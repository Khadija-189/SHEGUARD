import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, getAllRecords } from '../store/db';
import { hasPins, hashPin, isValidPinFormat, setPins, validatePins, verify } from './pinService';

describe('pinService', () => {
  beforeEach(async () => {
    await clearStore('pins');
  });

  it('validates format and inequality', () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('123456789')).toBe(false);
    expect(isValidPinFormat('12a4')).toBe(false);
    expect(validatePins('1234', '1234').duressPin).toBe('pins_must_differ');
    expect(validatePins('1234', '5678')).toEqual({});
  });

  it('rejects invalid pairs without storing', async () => {
    const r = await setPins('1234', '1234');
    expect(r.ok).toBe(false);
    expect(await getAllRecords('pins')).toHaveLength(0);
    expect(await hasPins()).toBe(false);
  });

  it('uses a random salt per hash', async () => {
    const a = await hashPin('1234');
    const b = await hashPin('1234');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it('stores only salt/hash and routes PINs correctly', async () => {
    expect((await setPins('123456', '8642')).ok).toBe(true);
    const stored = JSON.stringify(await getAllRecords('pins'));
    expect(stored).not.toContain('123456');
    expect(stored).not.toContain('8642');
    expect(await hasPins()).toBe(true);
    expect(await verify('123456')).toBe('normal');
    expect(await verify('8642')).toBe('duress');
    expect(await verify('0000')).toBe('invalid');
  });

  it('returns invalid when no PINs are set', async () => {
    expect(await verify('1234')).toBe('invalid');
  });
});
