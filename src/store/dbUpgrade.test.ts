import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { closeDb, getAllRecords, getRecord } from './db';
import { DB_NAME } from './schema';

describe('IndexedDB v1 -> v2 upgrade', () => {
  it('adds syncIdMap and keeps existing data', async () => {
    const v1 = await openDB(DB_NAME, 1, {
      upgrade(db) {
        for (const [name, key] of [['contacts', 'id'], ['sosRecords', 'id'], ['serviceEntries', 'id'], ['journeys', 'id'], ['safePlaces', 'id'], ['incidentReports', 'id'], ['pins', 'kind'], ['syncQueue', 'id']] as const) {
          const s = db.createObjectStore(name, { keyPath: key });
          if (name === 'syncQueue') s.createIndex('status', 'status');
          if (name === 'contacts') s.createIndex('isPrimary', 'isPrimary');
        }
      },
    });
    await v1.put('contacts', { id: 'c1', name: 'A', phone: '1234567', isPrimary: false, shareSelected: false, createdAt: 't', updatedAt: 't' });
    await v1.put('syncQueue', { id: 'q1', entityType: 'contact', entityId: 'c1', operation: 'create', createdAt: 't', status: 'pending' });
    v1.close();

    expect((await getRecord('contacts', 'c1'))?.name).toBe('A');
    expect((await getRecord('syncQueue', 'q1'))?.status).toBe('pending');
    expect(await getAllRecords('syncIdMap')).toEqual([]);
    await closeDb();
  });
});
