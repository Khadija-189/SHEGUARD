import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiGet, apiPost, apiRequestOrThrow, ApiRequestError, resetApiClientForTests } from './apiClient';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

afterEach(() => {
  vi.unstubAllGlobals();
  resetApiClientForTests();
});

describe('apiClient', () => {
  it('sends credentials and the CSRF header on writes, fetching the token first', async () => {
    const fn = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) =>
      String(url) === '/api/auth/csrf' ? json(200, { csrfToken: 'abc' }) : json(201, { ok: true }),
    );
    vi.stubGlobal('fetch', fn);
    const res = await apiPost('/api/contacts', { name: 'x' });
    expect(res).toMatchObject({ ok: true, status: 201 });
    const [, init] = fn.mock.calls[1]!;
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect((init!.headers as Record<string, string>)['x-csrf-token']).toBe('abc');
  });

  it('does not send a CSRF header on GET', async () => {
    const fn = vi.fn(async () => json(200, { a: 1 }));
    vi.stubGlobal('fetch', fn);
    expect(await apiGet('/api/x')).toMatchObject({ ok: true, data: { a: 1 } });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('types 503 database_not_configured, 401 and 429 with Retry-After', async () => {
    const replies = [
      json(503, { error: 'database_not_configured' }),
      json(401, { error: 'unauthenticated' }),
      json(429, { error: 'rate_limited' }, { 'Retry-After': '42' }),
    ];
    vi.stubGlobal('fetch', vi.fn(async () => replies.shift()!));
    expect(await apiGet('/a')).toMatchObject({ ok: false, error: { kind: 'backend_not_configured', status: 503 } });
    expect(await apiGet('/a')).toMatchObject({ ok: false, error: { kind: 'unauthenticated', status: 401 } });
    expect(await apiGet('/a')).toMatchObject({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 42 } });
  });

  it('reports validation fields, server errors and network failures', async () => {
    const replies = [json(400, { error: 'invalid_request', fields: { phone: 'invalid_phone' } }), json(500, { error: 'internal_error' })];
    vi.stubGlobal('fetch', vi.fn(async () => replies.shift()!));
    expect(await apiGet('/a')).toMatchObject({ ok: false, error: { kind: 'validation', fields: { phone: 'invalid_phone' } } });
    expect(await apiGet('/a')).toMatchObject({ ok: false, error: { kind: 'server' } });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('x'); }));
    expect(await apiGet('/a')).toMatchObject({ ok: false, error: { kind: 'network', status: 0, code: 'network_error' } });
  });

  it('retries once with a fresh token after csrf_failed', async () => {
    let writes = 0;
    const fn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url) === '/api/auth/csrf') return json(200, { csrfToken: 'fresh' });
      writes += 1;
      return writes === 1 ? json(403, { error: 'csrf_failed' }) : json(200, { ok: true });
    });
    vi.stubGlobal('fetch', fn);
    expect(await apiPost('/api/x', {})).toMatchObject({ ok: true });
    expect(writes).toBe(2);
  });

  it('apiRequestOrThrow throws a typed error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(401, { error: 'unauthenticated' })));
    await expect(apiRequestOrThrow('/a')).rejects.toBeInstanceOf(ApiRequestError);
  });
});
