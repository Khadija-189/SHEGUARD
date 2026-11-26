import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStore } from '../store/db';
import {
  createIncident,
  deleteIncident,
  generateIncidentText,
  getIncident,
  listIncidents,
  structureIncidentWithAi,
  updateIncident,
  validateIncident,
} from './incidentService';

const input = {
  title: 'Followed home',
  description: 'A man followed me',
  occurredAt: '2025-01-02T20:00',
  location: 'Main Market',
  notes: 'Wore a blue jacket',
};

describe('incidentService', () => {
  beforeEach(async () => {
    await clearStore('incidentReports');
    await clearStore('syncQueue');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('validates draft vs final', () => {
    expect(validateIncident({ title: 'a', description: '' }, 'draft')).toEqual({});
    expect(validateIncident({ title: 'a', description: ' ' }, 'final').description).toBe('description_required');
    expect(validateIncident({ title: ' ', description: 'x' }, 'draft').title).toBe('title_required');
  });

  it('creates, updates, lists and deletes', async () => {
    const r = await createIncident({ ...input, description: '' }, 'draft');
    if (!r.ok) throw new Error('unexpected');
    expect(r.report.state).toBe('draft');
    const rejected = await updateIncident(r.report.id, { ...input, description: '' }, 'final');
    expect(rejected.ok).toBe(false);
    const u = await updateIncident(r.report.id, input, 'final');
    if (!u.ok) throw new Error('unexpected');
    expect(u.report.state).toBe('final');
    expect((await listIncidents())).toHaveLength(1);
    await deleteIncident(r.report.id);
    expect(await getIncident(r.report.id)).toBeUndefined();
  });

  it('export text contains all fields', async () => {
    const r = await createIncident(input, 'final');
    if (!r.ok) throw new Error('unexpected');
    const text = generateIncidentText(r.report);
    for (const v of Object.values(input)) expect(text).toContain(v);
  });

  it('sends nothing without consent', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await structureIncidentWithAi(input, false)).toEqual({ ok: false, reason: 'consent_required' });
    expect(f).not.toHaveBeenCalled();
  });

  it('returns structured text with consent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('health')
          ? { ok: true, json: async () => ({ configured: true }) }
          : { ok: true, json: async () => ({ reply: 'Structured' }) },
      ),
    );
    expect(await structureIncidentWithAi(input, true)).toEqual({ ok: true, structured: 'Structured' });
  });
});
