import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStore, getAllRecords } from '../store/db';
import { createContact, toggleShare } from './contactsService';
import type { LocationResult } from './locationService';
import { composeSosMessage, finalizeSos, getCountdownSeconds, runSosFlow, type SosState } from './sosService';
import { saveSettings } from '../store/localStorage';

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
      'SOS from Ayesha Khan: I need help. My location: https://www.google.com/maps?q=31.5,74.3 (accuracy ±10m, 09:05). Please call me or contact local emergency services (Police 15, Rescue 1122).',
    );
    expect(composeSosMessage(okLocation, { name: 'Aisha Test', language: 'en', now, battery: 42 })).toContain('SOS from Aisha Test:');
    expect(composeSosMessage(okLocation, { name: 'Aisha', language: 'en', now, battery: 42 })).toContain('Battery: 42%.');
    expect(en.length).toBeLessThanOrEqual(340);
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
  it('countdown is Off by default and follows Settings (3, 5, 10)', () => {
    window.localStorage.clear();
    expect(getCountdownSeconds()).toBe(0);
    saveSettings({ sosCountdown: 5 });
    expect(getCountdownSeconds()).toBe(5);
    window.localStorage.clear();
  });

  it('with the countdown Off one tap goes straight to locating and ready, with no counting state', async () => {
    window.localStorage.clear();
    const states: SosState[] = [];
    const handle = runSosFlow({ testMode: false, onStateChange: (s) => states.push(s), getLocation: async () => okLocation });
    const outcome = await handle.done;
    expect(states).toEqual(['locating', 'ready']);
    if (outcome.cancelled) throw new Error('unexpected');
    expect(outcome.ready.location?.lat).toBe(31.5);
  });

  it('an explicit countdown still runs and can be cancelled', async () => {
    const handle = runSosFlow({ countdownSeconds: 3, testMode: false, getLocation: async () => okLocation });
    await vi.advanceTimersByTimeAsync(1000);
    handle.cancel();
    expect(await handle.done).toEqual({ cancelled: true });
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
