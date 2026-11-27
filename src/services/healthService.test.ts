import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchHealth } from './healthService';

afterEach(() => vi.unstubAllGlobals());

describe('fetchHealth', () => {
  it('normalizes a valid response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      configured: true, version: '2.0.0', time: 't', services: { database: 'configured', llm: 'bogus' },
    }))));
    const r = await fetchHealth();
    expect(r?.configured).toBe(true);
    expect(r?.services.database).toBe('configured');
    expect(r?.services.llm).toBe('not_configured');
    expect(r?.services.routing).toBe('not_configured');
  });
  it('returns null when unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('x'); }));
    expect(await fetchHealth()).toBeNull();
  });
});
