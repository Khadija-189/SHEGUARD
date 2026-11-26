import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStore, getAllRecords } from '../store/db';
import { createContact, toggleShare } from './contactsService';
import type { LocationResult } from './locationService';
import {
  clampCountdownSeconds,
  composeSosMessage,
  finalizeSos,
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

  it('composes the exact template with and without location', () => {
    expect(composeSosMessage(okLocation)).toBe(
      'EMERGENCY ALERT: I may need assistance. My current location is: 31.5, 74.3 https://www.google.com/maps?q=31.5,74.3. Please contact me or seek appropriate help.',
    );
    expect(composeSosMessage(null)).toContain('is: location unavailable.');
    expect(composeSosMessage({ status: 'denied' })).toContain('location unavailable');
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
    expect(outcome.ready.message).toContain('location unavailable');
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
