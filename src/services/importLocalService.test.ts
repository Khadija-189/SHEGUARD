import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllStores, putRecord } from '../store/db';
import { resetApiClientForTests } from './apiClient';
import { createContact } from './contactsService';
import { listQueue, processQueue, resetSyncStateForTests } from './syncService';
import {
  beginAccountSession,
  confirmImport,
  deferImport,
  detectLocalData,
  getImportDecision,
  importFlagKey,
  keepLocalOnly,
  resetImportStateForTests,
  shouldPromptImport,
} from './importLocalService';

/** Backend that is up, configured and signed in as `u1`; records every data request. */
function mockBackend() {
  const sent: Array<{ method: string; path: string; body: unknown }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const json = (status: number, b: unknown) => new Response(JSON.stringify(b), { status });
      if (path === '/api/health') return json(200, { configured: true, services: { database: 'configured' }, version: '2', time: 't' });
      if (path === '/api/auth/csrf') return json(200, { csrfToken: 'tok' });
      if (path === '/api/auth/me') return json(200, { user: { id: 'u1' } });
      sent.push({ method: init?.method ?? 'GET', path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (path === '/api/contacts') return json(201, { contact: { id: `s_${sent.length}` } });
      if (path === '/api/sos') return json(201, { event: { id: `s_${sent.length}` } });
      return json(200, {});
    }),
  );
  return sent;
}

async function seedSos(id: string, status: 'prepared' | 'test', withLocation: boolean) {
  await putRecord('sosRecords', {
    id,
    createdAt: new Date().toISOString(),
    status,
    location: withLocation ? { lat: 31.5, lng: 74.3, accuracy: 10, mapLink: 'x' } : null,
    recipientContactIds: [],
    message: '',
  });
}

describe('importLocalService', () => {
  beforeEach(async () => {
    await clearAllStores();
    window.localStorage.clear();
    resetSyncStateForTests();
    resetApiClientForTests();
    resetImportStateForTests();
    vi.unstubAllGlobals();
  });

  it('counts unsynced data per category and skips SOS tests', async () => {
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    await seedSos('s1', 'prepared', false);
    await seedSos('s2', 'test', false);
    const c = await detectLocalData();
    expect(c).toMatchObject({ contacts: 1, sos: 1, sosTests: 1, total: 2 });
  });

  it('prompts only for an undecided account that has data', async () => {
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    await beginAccountSession('u1');
    expect((await shouldPromptImport('u1'))?.contacts).toBe(1);
    // A contact saved after sign-in syncs on its own and must not trigger the import question again.
    await createContact({ name: 'Sara', phone: '+923011234567' });
    expect((await shouldPromptImport('u1'))?.contacts).toBe(1);
    keepLocalOnly('u1');
    expect(await shouldPromptImport('u1')).toBeNull();
  });

  it('holds pre-existing queued records until confirmation, and Not now imports nothing', async () => {
    const sent = mockBackend();
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    await beginAccountSession('u1');
    await processQueue({ force: true });
    expect(sent).toHaveLength(0);
    deferImport('u1');
    await processQueue({ force: true });
    expect(sent).toHaveLength(0);
    expect(getImportDecision('u1')).toBe('not_now');
    expect(await shouldPromptImport('u1')).not.toBeNull(); // asked again next time
  });

  it('confirm queues each record exactly once and never uploads SOS tests', async () => {
    const sent = mockBackend();
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    await seedSos('s1', 'prepared', true);
    await seedSos('s2', 'test', true);
    await beginAccountSession('u1');

    const first = await confirmImport('u1');
    const second = await confirmImport('u1');
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: true, enqueued: 0 });
    await vi.waitFor(async () => expect((await listQueue()).every((r) => r.status === 'synced')).toBe(true));

    const queue = await listQueue();
    expect(queue.filter((r) => r.entityType === 'contact')).toHaveLength(1);
    expect(queue.filter((r) => r.entityType === 'sos')).toHaveLength(1);
    expect(queue.some((r) => r.entityId === 's2')).toBe(false);
    expect(sent.filter((r) => r.path === '/api/contacts')).toHaveLength(1);
    const sos = sent.filter((r) => r.path === '/api/sos');
    expect(sos).toHaveLength(1);
    expect(sos[0]!.body).toMatchObject({ mode: 'real', lat: 31.5, lng: 74.3 });

    // Importing again after everything is mapped adds nothing.
    window.localStorage.removeItem(importFlagKey('u1'));
    resetImportStateForTests();
    await beginAccountSession('u1');
    expect((await detectLocalData()).total).toBe(0);
  });

  it('stores the choice under a sheguard.* key', async () => {
    await beginAccountSession('u1');
    expect(window.localStorage.getItem('sheguard.import.u1')).not.toBeNull();
  });
});
