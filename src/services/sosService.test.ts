import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStore, getAllRecords } from '../store/db';
import { createContact, toggleShare } from './contactsService';
import type { LocationResult } from './locationService';
import {
  clampCountdownSeconds,
  completeSos,
  composeSosMessage,
  finalizeSos,
  planSosDelivery,
  runSosFlow,
  type SosState,
} from './sosService';

const okLocation: LocationResult = {
  status: 'ok',
  lat: 31.5,
  lng: 74.3,
  accuracy: 10,
  mapLink: 'https://www.google.com/maps?q=31.5,74.3',
};

describe('sosService', () => {
  beforeEach(async () => {
    vi.useRealTimers();
    await clearStore('sosRecords');
    await clearStore('contacts');
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });
  afterEach(() => vi.useRealTimers());

  it('composes the help message in en, ur and Roman Urdu with and without location', () => {
    const now = new Date(2025, 0, 1, 9, 5);
    const en = composeSosMessage(okLocation, { name: 'Ayesha Khan', language: 'en', now });
    expect(en).toBe(
      'SOS from Ayesha: I need help. My location: https://www.google.com/maps?q=31.5,74.3 (accuracy ±10m, 09:05). Please call me or contact local emergency services (Police 15, Rescue 1122).',
    );
    expect(en.length).toBeLessThanOrEqual(320);
    expect(composeSosMessage(null, { name: '', language: 'en', now })).toBe(
      'SOS from a SHEGUARD user: I need help. Location unavailable – please call me. If you cannot reach me, contact local emergency services (Police 15, Rescue 1122).',
    );
    const ur = composeSosMessage(okLocation, { name: 'عائشہ', language: 'ur', now });
    expect(ur).toContain('مجھے مدد چاہیے');
    expect(ur).toContain(okLocation.mapLink);
    expect(composeSosMessage({ status: 'denied' }, { language: 'ur', now })).toContain('لوکیشن دستیاب نہیں');
    const rm = composeSosMessage(okLocation, { name: 'Sara', language: 'ur-roman', now });
    expect(rm).toContain('Mujhe madad chahiye');
    expect(rm).toContain('Sara');
    expect(rm).toContain('09:05');
    expect(composeSosMessage(null, { language: 'ur-roman', now })).toContain('Location dastiyab nahi');
    // Only the consented map link; nothing else URL-like.
    expect(en.match(/https?:\/\//g)).toHaveLength(1);
  });
  it('plans delivery: test never sends; provider only when configured and signed in; phone/desktop fallback otherwise', () => {
    const base = { isTest: false, providerConfigured: true, signedIn: true, recipientCount: 2, smsCapable: true };
    expect(planSosDelivery({ ...base, isTest: true })).toBe('test');
    expect(planSosDelivery(base)).toBe('provider');
    expect(planSosDelivery({ ...base, providerConfigured: false })).toBe('phone_sms');
    expect(planSosDelivery({ ...base, signedIn: false })).toBe('phone_sms');
    expect(planSosDelivery({ ...base, providerConfigured: false, smsCapable: false })).toBe('desktop');
    expect(planSosDelivery({ ...base, recipientCount: 0 })).toBe('none');
  });
  it('completeSos notifies exactly once for a real, configured, signed-in SOS', async () => {
    const notify = vi.fn(async () => ({ ok: true as const, sent: 1, failed: 0, skipped: 0, contacts: [] }));
    const ready = { message: 'm', location: null, isTest: false, defaultRecipientIds: ['a'] };
    const out = await completeSos(ready, ['a'], { providerConfigured: true, signedIn: true, notify });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(out.record.id);
    expect(out.auto?.ok).toBe(true);
  });
  it('completeSos never notifies in Test Mode, when not configured, signed out, or without recipients', async () => {
    const notify = vi.fn(async () => ({ ok: true as const, sent: 0, failed: 0, skipped: 0, contacts: [] }));
    const real = { message: 'm', location: null, isTest: false, defaultRecipientIds: ['a'] };
    const on = { providerConfigured: true, signedIn: true, notify };
    await completeSos({ ...real, isTest: true }, ['a'], on);
    await completeSos(real, ['a'], { ...on, providerConfigured: false });
    await completeSos(real, ['a'], { ...on, signedIn: false });
    await completeSos(real, [], on);
    expect(notify).not.toHaveBeenCalled();
  });
  it('a cancelled run never reaches completion, so nothing is saved or notified', async () => {
    const handle = runSosFlow({ countdownSeconds: 3, testMode: false, getLocation: async () => okLocation });
    handle.cancel();
    expect(await handle.done).toEqual({ cancelled: true });
    expect(await getAllRecords('sosRecords')).toHaveLength(0);
  });
  it('new contacts default to SOS alerts on', async () => {
    const c = await createContact({ name: 'Mina', phone: '03001112222' });
    if (!c.ok) throw new Error('unexpected');
    expect(c.contact.shareSelected).toBe(true);
  });
  it('clamps countdown to 3-30 with default 5', () => {
    expect(clampCountdownSeconds(1)).toBe(3);
    expect(clampCountdownSeconds(99)).toBe(30);
    expect(clampCountdownSeconds(undefined)).toBe(5);
    expect(clampCountdownSeconds(10)).toBe(10);
  });

  it('runs counting → locating → ready and continues without location on denial', async () => {
    const states: SosState[] = [];
    const ticks: number[] = [];
    const c = await createContact({ name: 'Sara', phone: '03001234567' });
    if (!c.ok) throw new Error('unexpected');
    await toggleShare(c.contact.id, true);

    const handle = runSosFlow({
      countdownSeconds: 3,
      testMode: false,
      onStateChange: (s) => states.push(s),
      onTick: (n) => ticks.push(n),
      getLocation: async () => ({ status: 'denied' }),
    });
    await vi.advanceTimersByTimeAsync(3000);
    const outcome = await handle.done;
    expect(ticks).toEqual([3, 2, 1, 0]);
    expect(states).toEqual(['counting', 'locating', 'ready']);
    if (outcome.cancelled) throw new Error('unexpected');
    expect(outcome.ready.location).toBeNull();
    expect(outcome.ready.message).toContain('Location unavailable');
    expect(outcome.ready.defaultRecipientIds).toEqual([c.contact.id]);
  });

  it('cancel stops the countdown and persists nothing', async () => {
    const getLocation = vi.fn(async () => okLocation);
    const handle = runSosFlow({ countdownSeconds: 5, testMode: false, getLocation });
    await vi.advanceTimersByTimeAsync(2000);
    handle.cancel();
    await vi.advanceTimersByTimeAsync(10000);
    expect(await handle.done).toEqual({ cancelled: true });
    expect(getLocation).not.toHaveBeenCalled();
    expect(await getAllRecords('sosRecords')).toHaveLength(0);
  });

  it('stores a prepared record, or a test-flagged record in Test_Mode', async () => {
    const run = async (testMode: boolean) => {
      const handle = runSosFlow({ countdownSeconds: 3, testMode, getLocation: async () => okLocation });
      await vi.advanceTimersByTimeAsync(3000);
      const outcome = await handle.done;
      if (outcome.cancelled) throw new Error('unexpected');
      return finalizeSos(outcome.ready, ['a']);
    };
    const real = await run(false);
    expect(real.status).toBe('prepared');
    expect(real.recipientContactIds).toEqual(['a']);
    expect(real.location?.lat).toBe(31.5);
    const test = await run(true);
    expect(test.status).toBe('test');
    expect(await getAllRecords('sosRecords')).toHaveLength(2);
  });
});
