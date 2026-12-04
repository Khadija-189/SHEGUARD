import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStore } from '../store/db';

const apiPost = vi.fn();
const apiPatch = vi.fn();
vi.mock('./apiClient', async (orig) => ({ ...(await orig<typeof import('./apiClient')>()), apiPost: (...a: unknown[]) => apiPost(...a), apiPatch: (...a: unknown[]) => apiPatch(...a) }));
const listGuardians = vi.fn();
vi.mock('./guardianService', () => ({ listGuardians: () => listGuardians() }));

import { createContact } from './contactsService';
import { cancelAlert, dispatchSos, flushOutbox } from './sosAlertService';
import { clearOutbox, getOutbox, listOutbox } from './sosOutbox';
import { cacheProfile } from './profileService';
import { recordServerId } from './syncService';
import type { SosReady } from './sosService';

const loc = { lat: 31.5, lng: 74.3, accuracy: 12, mapLink: 'https://www.google.com/maps?q=31.5,74.3' };
const ready = (over: Partial<SosReady> = {}): SosReady => ({
  message: 'SOS from Aisha Test: I need help.',
  location: loc,
  battery: 80,
  isTest: false,
  defaultRecipientIds: [],
  ...over,
});

const created: unknown[] = [];
beforeEach(async () => {
  window.localStorage.clear();
  created.length = 0;
  apiPost.mockReset();
  apiPatch.mockReset();
  listGuardians.mockReset();
  await clearStore('sosRecords');
  await clearStore('contacts');
  await clearOutbox();
  cacheProfile({ userId: 'u1', displayName: 'Aisha Test', phone: '' });
  apiPost.mockImplementation(async (path: string, body: unknown) => {
    if (path === '/api/sos') {
      created.push(body);
      return { ok: true, status: 201, data: { event: { id: 'evt-1' } } };
    }
    return { ok: true, status: 200, data: { guardianResults: [{ label: 'Sana', status: 'sent_to_provider' }] } };
  });
  apiPatch.mockResolvedValue({ ok: true, status: 200, data: {} });
});

async function twoContacts() {
  const a = await createContact({ name: 'Sana', phone: '03001112222' });
  const b = await createContact({ name: 'Mina', phone: '03003334444' });
  if (!a.ok || !b.ok) throw new Error('contact');
  await recordServerId('contact', a.contact.id, 'srv-a');
  await recordServerId('contact', b.contact.id, 'srv-b');
  return [a.contact.id, b.contact.id];
}

describe('dispatchSos', () => {
  it('online: creates the event with the device time and notifies guardians once; SMS only for contacts without a guardian link', async () => {
    const [a, b] = await twoContacts();
    listGuardians.mockResolvedValue([{ id: 'g1', contactId: 'srv-a', label: 'Sana', accepted: true, expired: false, devices: 1, lastAlertStatus: null, lastAlertAt: null }]);
    const out = await dispatchSos(ready(), [a!, b!], { signedIn: true, online: true });
    expect(out.delivery).toBe('sent');
    expect(out.guardiansSent).toBe(1);
    expect(out.smsContactIds).toEqual([b]);
    expect(apiPost).toHaveBeenCalledTimes(2);
    const body = created[0] as Record<string, unknown>;
    expect(body).toMatchObject({ mode: 'real', locationConsent: true, lat: 31.5, battery: 80, contactIds: ['srv-a', 'srv-b'] });
    expect(typeof body.occurredAt).toBe('string');
    expect(apiPost.mock.calls[1]![0]).toBe('/api/sos/evt-1/notify');
  });

  it('Test Mode never calls the server and never offers SMS', async () => {
    const [a] = await twoContacts();
    const out = await dispatchSos(ready({ isTest: true }), [a!], { signedIn: true, online: true });
    expect(out.delivery).toBe('test');
    expect(out.smsContactIds).toEqual([]);
    expect(apiPost).not.toHaveBeenCalled();
    expect(await listOutbox()).toHaveLength(0);
  });

  it('offline: queues in IndexedDB with time and location, offers SMS to every contact, sends nothing', async () => {
    const [a, b] = await twoContacts();
    const out = await dispatchSos(ready(), [a!, b!], { signedIn: true, online: false });
    expect(out.delivery).toBe('queued');
    expect(out.smsContactIds).toEqual([a, b]);
    expect(apiPost).not.toHaveBeenCalled();
    const [entry] = await listOutbox();
    expect(entry).toMatchObject({ id: out.record.id, location: { lat: 31.5, lng: 74.3, accuracy: 12 }, battery: 80 });
    expect(Date.parse(entry!.occurredAt)).toBeGreaterThan(0);
  });

  it('a queued alert is sent exactly once when the connection returns, with the original time', async () => {
    const [a] = await twoContacts();
    const out = await dispatchSos(ready(), [a!], { signedIn: true, online: false });
    const queued = await getOutbox(out.record.id);
    await Promise.all([flushOutbox(), flushOutbox()]);
    await flushOutbox();
    expect(created).toHaveLength(1);
    expect((created[0] as { occurredAt: string }).occurredAt).toBe(queued!.occurredAt);
    expect(apiPost.mock.calls.filter((c) => String(c[0]).endsWith('/notify'))).toHaveLength(1);
    expect((await getOutbox(out.record.id))?.done).toBe(true);
  });

  it('keeps the alert queued while the server is unreachable, without creating it twice on retry', async () => {
    const [a] = await twoContacts();
    apiPost.mockImplementationOnce(async () => ({ ok: false, error: { kind: 'network', status: 0, code: 'network_error' } }));
    const out = await dispatchSos(ready(), [a!], { signedIn: true, online: true });
    expect(out.delivery).toBe('queued');
    await flushOutbox();
    expect(created).toHaveLength(1);
    expect((await getOutbox(out.record.id))?.done).toBe(true);
  });
});

describe('cancelAlert (I\'m safe)', () => {
  it('after delivery it cancels the event on the server, which sends the follow-up', async () => {
    const [a] = await twoContacts();
    listGuardians.mockResolvedValue([]);
    const out = await dispatchSos(ready(), [a!], { signedIn: true, online: true });
    const res = await cancelAlert(out.record.id);
    expect(apiPatch).toHaveBeenCalledWith('/api/sos/evt-1', { status: 'cancelled' });
    expect(res.serverNotified).toBe(true);
  });

  it('before delivery the queued alert is dropped and nobody is contacted', async () => {
    const [a] = await twoContacts();
    const out = await dispatchSos(ready(), [a!], { signedIn: true, online: false });
    const res = await cancelAlert(out.record.id);
    expect(res.neverSent).toBe(true);
    await flushOutbox();
    expect(apiPost).not.toHaveBeenCalled();
    expect(apiPatch).not.toHaveBeenCalled();
  });

  it('offline after delivery keeps the cancellation and sends it when the connection returns', async () => {
    const [a] = await twoContacts();
    listGuardians.mockResolvedValue([]);
    const out = await dispatchSos(ready(), [a!], { signedIn: true, online: true });
    apiPatch.mockResolvedValueOnce({ ok: false, error: { kind: 'network', status: 0, code: 'network_error' } });
    expect((await cancelAlert(out.record.id)).serverNotified).toBe(false);
    await flushOutbox();
    expect(apiPatch).toHaveBeenCalledTimes(2);
    expect((await getOutbox(out.record.id))?.cancelSent).toBe(true);
  });
});
