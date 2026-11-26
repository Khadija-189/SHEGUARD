import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStore } from '../store/db';
import { createContact } from './contactsService';
import { displayStatus, enqueue, listQueue, processQueue, removeFromQueue } from './syncService';

describe('syncService', () => {
  beforeEach(async () => {
    await clearStore('syncQueue');
    await clearStore('contacts');
  });
  afterEach(() => vi.restoreAllMocks());

  it('enqueues a pending record on contact write and shows it as local only without endpoint', async () => {
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    const q = await listQueue();
    expect(q).toHaveLength(1);
    expect(q[0]!.status).toBe('pending');
    expect(displayStatus(q[0]!, null)).toBe('local-only');
    expect(displayStatus(q[0]!, 'http://x')).toBe('pending');
  });

  it('does nothing without an endpoint', async () => {
    await enqueue('sos', 's1', 'create');
    const s = await processQueue(null);
    expect(s.pending).toBe(1);
    expect((await listQueue())[0]!.status).toBe('pending');
  });

  it('marks synced only on explicit ack, error otherwise, and retains records', async () => {
    const a = (await enqueue('contact', 'a', 'create'))!;
    const b = (await enqueue('contact', 'b', 'create'))!;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ results: [{ id: a.id, status: 'synced' }] }),
      }),
    );
    await processQueue('http://x/api/sync');
    const q = await listQueue();
    expect(q.find((r) => r.id === a.id)!.status).toBe('synced');
    const rb = q.find((r) => r.id === b.id)!;
    expect(rb.status).toBe('error');
    expect(rb.lastError).toBe('not_acknowledged');
    vi.unstubAllGlobals();
  });

  it('sets error on network failure and keeps record until user removes it', async () => {
    const a = (await enqueue('sos', 's', 'create'))!;
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('x')));
    await processQueue('http://x');
    expect((await listQueue())[0]).toMatchObject({ status: 'error', lastError: 'network_error' });
    await removeFromQueue(a.id);
    expect(await listQueue()).toHaveLength(0);
    vi.unstubAllGlobals();
  });
});
