import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { clearAllStores, getAllRecords, putRecord } from '../store/db';
import { exportLocalData, importIntoLocal, isLocalDataEmpty, parseImportText } from './accountTransfer';

const contact = (id: string, name: string, isPrimary = false) => ({
  id,
  name,
  phone: '+15550123',
  isPrimary,
  shareSelected: true,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
});

/** Everything except ids, which import regenerates. Contact references are compared by contact name. */
async function comparable() {
  const contacts = await getAllRecords('contacts');
  const name = new Map(contacts.map((c) => [c.id, c.name]));
  const strip = <T extends { id: string }>(r: T) => {
    const { id: _id, ...rest } = r;
    return rest;
  };
  const sort = <T,>(a: T[]) => [...a].sort((x, y) => (JSON.stringify(x) < JSON.stringify(y) ? -1 : 1));
  return {
    contacts: sort(contacts.map(strip)),
    sos: sort((await getAllRecords('sosRecords')).map((r) => ({ ...strip(r), recipientContactIds: r.recipientContactIds.map((i) => name.get(i)).sort() }))),
    journeys: sort((await getAllRecords('journeys')).map((j) => ({ ...strip(j), emergencyContactId: name.get(j.emergencyContactId) ?? '' }))),
    places: sort((await getAllRecords('safePlaces')).map(strip)),
    reports: sort((await getAllRecords('incidentReports')).map(strip)),
  };
}

describe('accountTransfer (device data)', () => {
  beforeEach(async () => {
    await clearAllStores();
  });

  it('exports device data in the shared format without PINs', async () => {
    await putRecord('contacts', contact('c1', 'Amina'));
    await putRecord('pins', { kind: 'normal', hash: 'h', salt: 's' } as never);
    const file = await exportLocalData();
    expect(file.format).toBe('sheguard-export');
    expect(file.source).toBe('local');
    expect(file.local?.contacts).toHaveLength(1);
    expect(JSON.stringify(file)).not.toContain('"hash"');
  });

  it('round-trips: export -> clear -> import -> same data (new ids)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,18}[A-Za-z]$/), { minLength: 1, maxLength: 4 }),
        fc.array(fc.record({ name: fc.stringMatching(/^[A-Za-z]{1,12}$/), lat: fc.double({ min: -90, max: 90, noNaN: true }).map((x) => (x === 0 ? 0 : x)) }), { maxLength: 3 }),
        async (names, places) => {
          await clearAllStores();
          for (const [i, n] of names.entries()) await putRecord('contacts', contact(`c${i}`, n, i === 0));
          for (const [i, p] of places.entries()) await putRecord('safePlaces', { id: `p${i}`, name: p.name, address: 'Somewhere', lat: p.lat, lng: 10 });
          await putRecord('sosRecords', { id: 's1', createdAt: '2025-02-01T00:00:00.000Z', status: 'prepared', location: null, recipientContactIds: ['c0'], message: 'help' });
          await putRecord('journeys', {
            id: 'j1', start: 'A', destination: 'B', date: '2025-02-01', departureTime: '10:00', arrivalTime: '11:00',
            emergencyContactId: 'c0', notes: '', status: 'ended', checkIns: [{ timestamp: '2025-02-01T10:30:00.000Z' }],
          });
          const before = await comparable();
          const text = JSON.stringify(await exportLocalData());
          await clearAllStores();
          const parsed = await parseImportText(text);
          if (!parsed.ok) throw new Error(parsed.reason);
          const res = await importIntoLocal(parsed.file);
          expect(res.ok).toBe(true);
          expect(await comparable()).toEqual(before);
        },
      ),
      { numRuns: 20 },
    );
  });

  it('refuses to import into non-empty storage and changes nothing', async () => {
    await putRecord('contacts', contact('c1', 'Existing'));
    const parsed = await parseImportText(
      JSON.stringify({ format: 'sheguard-export', formatVersion: 1, source: 'server', exportedAt: '2025-01-01T00:00:00Z', trustedContacts: [{ id: 'x', name: 'New', phone: '+15550124' }] }),
    );
    if (!parsed.ok) throw new Error('should parse');
    expect(await importIntoLocal(parsed.file)).toEqual({ ok: false, reason: 'local_not_empty' });
    expect((await getAllRecords('contacts')).map((c) => c.name)).toEqual(['Existing']);
  });

  it('maps an account file onto device stores and reports what it cannot store', async () => {
    const parsed = await parseImportText(
      JSON.stringify({
        format: 'sheguard-export', formatVersion: 1, source: 'server', exportedAt: '2025-01-01T00:00:00Z',
        trustedContacts: [{ id: 'x', name: 'New', phone: '+15550124' }],
        incidents: [{ id: 'i', category: 'theft', occurredAt: '2025-01-01T00:00:00Z', description: 'd' }],
        cycleRecords: [{ id: 'y', startDate: '2025-01-01' }],
      }),
    );
    if (!parsed.ok) throw new Error('should parse');
    const res = await importIntoLocal(parsed.file);
    expect(res.ok && res.report.imported).toMatchObject({ contacts: 1, incidentReports: 1 });
    expect(res.ok && res.report.notSupportedLocally).toEqual({ cycleRecords: 1 });
    expect(await isLocalDataEmpty()).toBe(false);
  });

  it('rejects foreign, malformed and oversized text', async () => {
    expect(await parseImportText('not json')).toEqual({ ok: false, reason: 'not_json' });
    expect(await parseImportText('{"a":1}')).toEqual({ ok: false, reason: 'not_sheguard_export' });
    expect(await parseImportText('[]')).toEqual({ ok: false, reason: 'not_sheguard_export' });
    const bad = JSON.stringify({ format: 'sheguard-export', formatVersion: 1, source: 'server', exportedAt: '2025-01-01T00:00:00Z', trustedContacts: [{ id: 'x', name: '', phone: '1' }] });
    expect(await parseImportText(bad)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await parseImportText(' '.repeat(2 * 1024 * 1024 + 1))).toEqual({ ok: false, reason: 'too_large' });
    expect(await isLocalDataEmpty()).toBe(true);
  });
});
