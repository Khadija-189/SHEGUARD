import 'fake-indexeddb/auto';
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import { PAKISTAN_SERVICES } from '../data/pakistanServices';
import { clearStore } from '../store/db';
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

  it('seed entries are all unverified with no verification date', () => {
    expect(PAKISTAN_SERVICES.length).toBeGreaterThan(0);
    for (const e of PAKISTAN_SERVICES) {
      expect(e.verificationStatus).toBe('unverified');
      expect(e.lastVerifiedAt).toBeNull();
    }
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
