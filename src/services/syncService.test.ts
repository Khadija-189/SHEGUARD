import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStore, getAllRecords, putRecord } from '../store/db';
import { resetApiClientForTests } from './apiClient';
import { createContact } from './contactsService';
import {
  displayStatus,
  enqueue,
  enqueueConsent,
  getServerId,
  getSyncMode,
  listQueue,
  processQueue,
  removeFromQueue,
  resetSyncStateForTests,
  retryRecord,
} from './syncService';

interface Call {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
}
interface Reply {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

/** Fake backend: health, csrf and auth/me are built in; everything else goes to `handler`. */
function mockBackend(
  handler: (c: Call) => Reply | 'network-error' = () => ({ status: 200, body: {} }),
  opts: { database?: 'configured' | 'not_configured'; signedIn?: boolean } = {},
) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const call: Call = { method, path, body, headers: (init?.headers ?? {}) as Record<string, string> };
    calls.push(call);
    const json = (status: number, b: unknown, headers: Record<string, string> = {}) =>
      new Response(status === 204 ? null : JSON.stringify(b), { status, headers });
    if (path === '/api/health') {
      return json(200, { configured: true, services: { database: opts.database ?? 'configured' }, version: '2', time: 't' });
    }
    if (path === '/api/auth/csrf') return json(200, { csrfToken: 'tok' });
    if (path === '/api/auth/me') {
      return opts.signedIn === false ? json(401, { error: 'unauthenticated' }) : json(200, { user: { id: 'u1' } });
    }
    const reply = handler(call);
    if (reply === 'network-error') throw new TypeError('Failed to fetch');
    return json(reply.status ?? 200, reply.body ?? {}, reply.headers);
  });
  vi.stubGlobal('fetch', fn);
  return {
    calls,
    /** Requests that carry user data (anything except health/csrf/me). */
    dataCalls: () => calls.filter((c) => !['/api/health', '/api/auth/csrf', '/api/auth/me'].includes(c.path)),
  };
}

const contactRow = { id: 'c1', name: 'Ayesha', phone: '+923001234567', isPrimary: true, shareSelected: true, createdAt: 't', updatedAt: 't' };

describe('syncService', () => {
  beforeEach(async () => {
    resetSyncStateForTests();
    resetApiClientForTests();
    for (const s of ['syncQueue', 'syncIdMap', 'contacts', 'sosRecords', 'journeys', 'incidentReports'] as const) await clearStore(s);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('enqueues a pending record on contact write and shows it as local only until sync is available', async () => {
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    const q = await listQueue();
    expect(q).toHaveLength(1);
    expect(q[0]!.status).toBe('pending');
    expect(displayStatus(q[0]!, false)).toBe('local-only');
    expect(displayStatus(q[0]!, true)).toBe('pending');
  });

  it('sends a record queued while a pass is already running within the same processQueue call', async () => {
    const api = mockBackend((c) => (c.method === 'POST' ? { status: 201, body: { contact: { id: `srv-${c.body && (c.body as { name: string }).name}` } } } : {}));
    await putRecord('contacts', contactRow);
    await putRecord('contacts', { ...contactRow, id: 'c2', name: 'Bilal', isPrimary: false });
    await enqueue('contact', 'c1', 'create');
    const first = processQueue({ force: true });
    await enqueue('contact', 'c2', 'create'); // arrives while the first pass runs
    await first;
    expect(api.dataCalls().filter((c) => c.method === 'POST')).toHaveLength(2);
    expect((await listQueue()).every((r) => r.status === 'synced')).toBe(true);
  });
  it('sends nothing when the user is signed out and stays local-only', async () => {
    const api = mockBackend(() => ({ status: 201, body: {} }), { signedIn: false });
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    const s = await processQueue();
    expect(api.dataCalls()).toHaveLength(0);
    expect(getSyncMode()).toBe('signed-out');
    expect(s.pending).toBe(1);
    expect((await listQueue())[0]!.status).toBe('pending');
  });

  it('sends nothing when the backend database is not configured', async () => {
    const api = mockBackend(undefined, { database: 'not_configured' });
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    await processQueue();
    expect(api.calls.map((c) => c.path)).toEqual(['/api/health']);
    expect(getSyncMode()).toBe('local-only-backend');
  });

  it('marks synced only after 2xx, stores the id mapping, and uses PATCH/DELETE with the server id', async () => {
    const api = mockBackend((c) => (c.method === 'POST' ? { status: 201, body: { contact: { id: 'srv-1' } } } : { body: { ok: true } }));
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    await processQueue();
    const post = api.dataCalls()[0]!;
    expect(post).toMatchObject({ method: 'POST', path: '/api/contacts' });
    expect(post.body).toMatchObject({ name: 'Ayesha', phone: '+923001234567', isPrimary: true, notifySos: true });
    expect(post.headers['x-csrf-token']).toBe('tok');
    expect((await listQueue())[0]!.status).toBe('synced');
    expect((await getServerId('contact', 'c1'))?.serverId).toBe('srv-1');

    await putRecord('contacts', { ...contactRow, name: 'Ayesha K' });
    await enqueue('contact', 'c1', 'update');
    await processQueue();
    expect(api.dataCalls()[1]).toMatchObject({ method: 'PATCH', path: '/api/contacts/srv-1' });

    await enqueue('contact', 'c1', 'delete');
    await processQueue();
    expect(api.dataCalls()[2]).toMatchObject({ method: 'DELETE', path: '/api/contacts/srv-1' });
    expect(await getServerId('contact', 'c1')).toBeUndefined();
    expect((await listQueue()).every((r) => r.status === 'synced')).toBe(true);
  });

  it('keeps a 4xx-rejected record as error with lastError, then Retry succeeds', async () => {
    let reject = true;
    mockBackend(() =>
      reject
        ? { status: 400, body: { error: 'invalid_request', fields: { phone: 'invalid_phone' } } }
        : { status: 201, body: { contact: { id: 'srv-9' } } },
    );
    await putRecord('contacts', contactRow);
    const rec = (await enqueue('contact', 'c1', 'create'))!;
    await processQueue();
    let r = (await listQueue())[0]!;
    expect(r).toMatchObject({ status: 'error' });
    expect(r.lastError).toContain('invalid_phone');
    // errors are not retried automatically
    reject = false;
    await processQueue();
    expect((await listQueue())[0]!.status).toBe('error');
    await retryRecord(rec.id);
    await processQueue();
    r = (await listQueue())[0]!;
    expect(r.status).toBe('synced');
    expect(r.lastError).toBeUndefined();
  });

  it('keeps the record when the user deletes a rejected one (Delete)', async () => {
    mockBackend(() => ({ status: 409, body: { error: 'contact_limit_reached' } }));
    await putRecord('contacts', contactRow);
    const rec = (await enqueue('contact', 'c1', 'create'))!;
    await processQueue();
    expect((await listQueue())[0]).toMatchObject({ status: 'error', lastError: 'contact_limit_reached' });
    await removeFromQueue(rec.id);
    expect(await listQueue()).toHaveLength(0);
  });

  it('pauses the queue on 401 and leaves records pending', async () => {
    const api = mockBackend(() => ({ status: 401, body: { error: 'unauthenticated' } }));
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    await enqueue('contact', 'c1', 'update');
    await processQueue();
    expect(getSyncMode()).toBe('paused-sign-in');
    expect(api.dataCalls()).toHaveLength(1); // second record not attempted
    expect((await listQueue()).map((r) => r.status)).toEqual(['pending', 'pending']);
    expect(displayStatus((await listQueue())[0]!)).toBe('local-only');
  });

  it('keeps records pending with backoff on network failure and on 5xx', async () => {
    let mode: 'network-error' | 503 | 'ok' = 'network-error';
    const api = mockBackend(() => (mode === 'network-error' ? 'network-error' : mode === 503 ? { status: 503, body: { error: 'unavailable' } } : { status: 201, body: { contact: { id: 's' } } }));
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    await processQueue();
    let r = (await listQueue())[0]!;
    expect(r.status).toBe('pending');
    expect(r.attempts).toBe(1);
    expect(r.nextAttemptAt).toBeDefined();
    expect(Date.parse(r.nextAttemptAt!)).toBeGreaterThan(Date.now());

    // still backing off: not retried without force
    const before = api.dataCalls().length;
    mode = 503;
    await processQueue();
    expect(api.dataCalls().length).toBe(before);
    await processQueue({ force: true });
    r = (await listQueue())[0]!;
    expect(r).toMatchObject({ status: 'pending', attempts: 2 });

    mode = 'ok';
    await processQueue({ force: true });
    expect((await listQueue())[0]!.status).toBe('synced');
  });

  it('honours Retry-After on 429 and stays pending', async () => {
    mockBackend(() => ({ status: 429, body: { error: 'rate_limited' }, headers: { 'Retry-After': '120' } }));
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    await processQueue();
    const r = (await listQueue())[0]!;
    expect(r.status).toBe('pending');
    const wait = Date.parse(r.nextAttemptAt!) - Date.now();
    expect(wait).toBeGreaterThan(100_000);
    expect(wait).toBeLessThanOrEqual(120_000);
  });

  it('sends test-mode SOS as mode "test" without coordinates or delivery status', async () => {
    const api = mockBackend(() => ({ status: 201, body: { event: { id: 'ev-1' } } }));
    await putRecord('sosRecords', {
      id: 's1', createdAt: 't', status: 'test',
      location: { lat: 1, lng: 2, accuracy: 5, mapLink: 'x' }, recipientContactIds: [], message: 'Test SOS',
    });
    await enqueue('sos', 's1', 'create');
    await processQueue();
    const body = api.dataCalls()[0]!.body as Record<string, unknown>;
    expect(api.dataCalls()[0]!.path).toBe('/api/sos');
    expect(body).toMatchObject({ mode: 'test', locationConsent: false, contactIds: [] });
    expect(body).not.toHaveProperty('lat');
    expect(body).not.toHaveProperty('deliveryStatus');
    expect((await getServerId('sos', 's1'))?.serverId).toBe('ev-1');
  });

  it('sends real SOS coordinates only with a captured location, maps contact ids, never sets deliveryStatus', async () => {
    const api = mockBackend((c) => (c.path === '/api/contacts' ? { status: 201, body: { contact: { id: 'srv-c' } } } : { status: 201, body: { event: { id: 'ev-2' } } }));
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    await putRecord('sosRecords', {
      id: 's2', createdAt: 't', status: 'prepared',
      location: { lat: 31.5, lng: 74.3, accuracy: 5, mapLink: 'x' }, recipientContactIds: ['c1', 'gone'], message: 'Help',
    });
    await putRecord('sosRecords', { id: 's3', createdAt: 't', status: 'prepared', location: null, recipientContactIds: [], message: 'Help' });
    await enqueue('sos', 's2', 'create');
    await enqueue('sos', 's3', 'create');
    await processQueue();
    const [, withLoc, noLoc] = api.dataCalls().map((c) => c.body as Record<string, unknown>);
    expect(withLoc).toMatchObject({ mode: 'real', locationConsent: true, lat: 31.5, lng: 74.3, contactIds: ['srv-c'] });
    expect(withLoc).not.toHaveProperty('deliveryStatus');
    expect(noLoc).toMatchObject({ mode: 'real', locationConsent: false });
    expect(noLoc).not.toHaveProperty('lat');
  });

  it('syncs a journey, then check-ins and completion with the mapped server id', async () => {
    const api = mockBackend((c) =>
      c.method === 'POST' && c.path === '/api/journeys' ? { status: 201, body: { journey: { id: 'j-srv' } } } : { body: {} },
    );
    const journey = {
      id: 'j1', start: 'A', destination: 'B', date: '2030-01-01', departureTime: '10:00', arrivalTime: '11:00',
      emergencyContactId: '', notes: '', status: 'active' as const, checkIns: [{ timestamp: 't1' }],
    };
    await putRecord('journeys', journey);
    await enqueue('journey', 'j1', 'create');
    await processQueue();
    const calls = api.dataCalls();
    expect(calls[0]!.body).toMatchObject({ startText: 'A', destinationText: 'B', status: 'active', shareConsent: false });
    expect(calls[1]).toMatchObject({ method: 'POST', path: '/api/journeys/j-srv/checkins' });

    await putRecord('journeys', { ...journey, status: 'ended', checkIns: [{ timestamp: 't1' }, { timestamp: 't2' }] });
    await enqueue('journey', 'j1', 'update');
    await processQueue();
    const later = api.dataCalls().slice(2);
    expect(later.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /api/journeys/j-srv/checkins', // only the new check-in
      'PATCH /api/journeys/j-srv',
    ]);
    expect(later[1]!.body).toEqual({ status: 'completed' });
  });

  it('syncs incidents and consent changes', async () => {
    const api = mockBackend((c) => (c.path === '/api/incidents' ? { status: 201, body: { incident: { id: 'i-srv' } } } : { body: { consent: {} } }));
    await putRecord('incidentReports', {
      id: 'i1', title: 'Title', description: 'Details', occurredAt: '2030-01-01T10:00', location: 'Park', notes: 'n',
      state: 'final', createdAt: '2030-01-01T12:00:00.000Z', updatedAt: 't',
    });
    await enqueue('incident', 'i1', 'create');
    await enqueueConsent('location_sharing', true, '2025-01');
    await processQueue();
    const [inc, consent] = api.dataCalls();
    expect(inc!.body).toMatchObject({ category: 'other', notes: 'n' });
    expect((inc!.body as { description: string }).description).toContain('Details');
    expect(consent).toMatchObject({ method: 'PUT', path: '/api/users/consents' });
    expect(consent!.body).toEqual({ purpose: 'location_sharing', state: 'granted', policyVersion: '2025-01' });
    expect((await listQueue()).map((r) => r.status)).toEqual(['synced', 'synced']);
  });

  it('drops a delete for something that was never synced instead of calling the server', async () => {
    const api = mockBackend();
    await enqueue('contact', 'never', 'delete');
    await processQueue();
    expect(api.dataCalls()).toHaveLength(0);
    expect(await listQueue()).toHaveLength(0);
  });

  it('keeps all queue stores intact (id mapping lives in its own store)', async () => {
    mockBackend(() => ({ status: 201, body: { contact: { id: 'srv-1' } } }));
    await putRecord('contacts', contactRow);
    await enqueue('contact', 'c1', 'create');
    await processQueue();
    expect(await getAllRecords('syncIdMap')).toHaveLength(1);
  });
});
