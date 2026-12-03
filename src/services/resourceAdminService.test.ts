import 'fake-indexeddb/auto';
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import { LEGACY_SEED_ENTRIES, PAKISTAN_SERVICES, SEED_VERSION } from '../data/pakistanServices';
import { clearStore, getDb } from '../store/db';
import {
  addServiceEntry,
  deleteServiceEntry,
  exportServiceEntries,
  groupByCategory,
  importServiceEntries,
  listRegions,
  listServiceEntries,
  ResourceValidationError,
  SERVICE_CATEGORIES,
  updateServiceEntry,
  verifyServiceEntry,
} from './resourceAdminService';

describe('resourceAdminService read path', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearStore('serviceEntries');
  });

  it('seed: four entries verified with source and date; Fire 16 stays unverified', () => {
    const verified = PAKISTAN_SERVICES.filter((e) => e.verificationStatus === 'verified');
    expect(verified.map((e) => e.number).sort()).toEqual(['1043', '1122', '115', '15']);
    for (const e of verified) {
      expect(e.lastVerifiedAt).toBe('2026-11-29');
      expect(e.source).toMatch(/^https:\/\//);
    }
    const fire = PAKISTAN_SERVICES.find((e) => e.number === '16')!;
    expect(fire.verificationStatus).toBe('unverified');
    expect(fire.lastVerifiedAt).toBeNull();
    expect(PAKISTAN_SERVICES.find((e) => e.number === '1043')!.region).toBe('Punjab');
  });

  it('refreshes unedited legacy seed rows for existing users, never edited or user-added rows', async () => {
    const legacy = (id: string) => LEGACY_SEED_ENTRIES.find((e) => e.id === id)!;
    const db = await getDb();
    for (const l of LEGACY_SEED_ENTRIES) await db.put('serviceEntries', { ...l });
    // user edited Edhi (name changed) and added their own entry
    await db.put('serviceEntries', { ...legacy('seed-pk-ambulance-115'), name: 'My Ambulance' });
    await db.put('serviceEntries', {
      id: 'mine', category: 'police', name: 'Mine', number: '1', description: '', region: 'X',
      verificationStatus: 'unverified', lastVerifiedAt: null,
    });
    window.localStorage.setItem('sheguard.servicesSeeded', 'true');

    const all = await listServiceEntries();
    const byId = new Map(all.map((e) => [e.id, e]));
    expect(byId.get('seed-pk-police-15')!.verificationStatus).toBe('verified');
    expect(byId.get('seed-pk-police-15')!.source).toBeTruthy();
    expect(byId.get('seed-pk-fire-16')!.verificationStatus).toBe('unverified');
    expect(byId.get('seed-pk-ambulance-115')!.name).toBe('My Ambulance');
    expect(byId.get('seed-pk-ambulance-115')!.verificationStatus).toBe('unverified');
    expect(byId.get('mine')!.name).toBe('Mine');
    expect(window.localStorage.getItem('sheguard.servicesSeedVersion')).toBe(String(SEED_VERSION));
  });

  it('does not resurrect a deleted seed entry when refreshing', async () => {
    const db = await getDb();
    await db.put('serviceEntries', { ...LEGACY_SEED_ENTRIES.find((e) => e.id === 'seed-pk-police-15')! });
    window.localStorage.setItem('sheguard.servicesSeeded', 'true');
    const all = await listServiceEntries();
    expect(all.map((e) => e.id)).toEqual(['seed-pk-police-15']);
  });

  it('lists seeded entries and filters by region', async () => {
    expect(await listServiceEntries()).toHaveLength(PAKISTAN_SERVICES.length);
    const pk = await listServiceEntries('Pakistan');
    expect(pk.every((e) => e.region === 'Pakistan')).toBe(true);
    expect(await listServiceEntries('Nowhere')).toEqual([]);
    expect(await listRegions()).toContain('Pakistan');
  });

  it('groups by category, keeping empty categories', async () => {
    const groups = groupByCategory(await listServiceEntries());
    expect(Object.keys(groups)).toEqual(SERVICE_CATEGORIES);
    expect(groups.police.length).toBeGreaterThan(0);
    expect(groups.hospital).toEqual([]);
  });
});

const base = { category: 'hospital' as const, name: 'Test Hospital', number: '', description: '', region: 'X' };

describe('resourceAdminService CRUD and verification', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearStore('serviceEntries');
  });

  it('adds entries as unverified, verifies, and edit resets verification', async () => {
    const e = await addServiceEntry(base);
    expect(e.verificationStatus).toBe('unverified');
    const v = await verifyServiceEntry(e.id, '2024-01-01T00:00:00.000Z');
    expect(v.verificationStatus).toBe('verified');
    const u = await updateServiceEntry(e.id, { name: 'Renamed' });
    expect(u.verificationStatus).toBe('unverified');
    expect(u.lastVerifiedAt).toBeNull();
  });

  it('rejects missing name or category with field-specific errors', async () => {
    await expect(addServiceEntry({ ...base, name: '  ' })).rejects.toBeInstanceOf(ResourceValidationError);
    const err = await addServiceEntry({ ...base, category: undefined as never }).catch((x) => x);
    expect(err.errors.category).toBeTruthy();
    expect(err.errors.name).toBeUndefined();
    const e = await addServiceEntry(base);
    await expect(updateServiceEntry(e.id, { name: '' })).rejects.toBeInstanceOf(ResourceValidationError);
  });

  it('deletes entries', async () => {
    const e = await addServiceEntry(base);
    await deleteServiceEntry(e.id);
    expect((await listServiceEntries()).find((x) => x.id === e.id)).toBeUndefined();
  });
});

describe('resourceAdminService JSON export/import', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearStore('serviceEntries');
  });

  const entryArb = fc.record({
    id: fc.uuid(),
    category: fc.constantFrom(...SERVICE_CATEGORIES),
    name: fc.string({ minLength: 1 }).filter((s) => s.trim() !== ''),
    number: fc.string(),
    description: fc.string(),
    region: fc.string(),
    verificationStatus: fc.constantFrom('verified' as const, 'unverified' as const),
    lastVerifiedAt: fc.option(fc.date({ noInvalidDate: true }).map((d) => d.toISOString()), { nil: null }),
  });

  it('round-trips export -> import -> export', async () => {
    // Validates: Requirements 24.6, 24.7
    await fc.assert(
      fc.asyncProperty(fc.uniqueArray(entryArb, { selector: (e) => e.id }), async (entries) => {
        await importServiceEntries(JSON.stringify({ version: 1, entries }));
        const first = await exportServiceEntries();
        await importServiceEntries(first);
        expect(await exportServiceEntries()).toBe(first);
        expect(JSON.parse(first).entries).toHaveLength(entries.length);
      }),
      { numRuns: 25 },
    );
  });

  it('rejects malformed imports and leaves stored data unchanged', async () => {
    const e = await addServiceEntry(base);
    const before = await exportServiceEntries();
    const good = JSON.parse(before).entries[0];
    const bad = [
      'not json',
      '{}',
      JSON.stringify({ entries: [{ ...good, name: '' }] }),
      JSON.stringify({ entries: [{ ...good, category: 'bogus' }] }),
      JSON.stringify({ entries: [good, { ...good, verificationStatus: 'maybe' }] }),
      JSON.stringify({ entries: [good, good] }),
      JSON.stringify({ entries: [42] }),
    ];
    for (const b of bad) {
      await expect(importServiceEntries(b)).rejects.toThrow();
      expect(await exportServiceEntries()).toBe(before);
    }
    expect((await listServiceEntries()).some((x) => x.id === e.id)).toBe(true);
  });
});
