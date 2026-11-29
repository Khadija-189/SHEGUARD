// @vitest-environment node
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { getApiDb, type Db } from './db.js';
import { consume, getClientIp, rateLimit, rateLimitKey, RATE_LIMIT_PRESETS } from './rateLimit.js';

let db: Db;
beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  db = await getApiDb();
}, 120000);

describe('rate limiter', () => {
  it('allows exactly `limit` requests then rejects with retryAfterSeconds', async () => {
    const preset = { limit: 3, windowSeconds: 60 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consume('t-seq', '1.1.1.1', preset, db));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[3]!.retryAfterSeconds).toBeGreaterThan(0);
    expect(results[3]!.retryAfterSeconds).toBeLessThanOrEqual(20);
  });

  it('isolates clients and routes', async () => {
    const preset = { limit: 1, windowSeconds: 60 };
    expect((await consume('t-iso', 'a', preset, db)).allowed).toBe(true);
    expect((await consume('t-iso', 'a', preset, db)).allowed).toBe(false);
    expect((await consume('t-iso', 'b', preset, db)).allowed).toBe(true);
    expect((await consume('t-iso-2', 'a', preset, db)).allowed).toBe(true);
  });

  it('refills over time', async () => {
    const preset = { limit: 1, windowSeconds: 1 };
    expect((await consume('t-refill', 'a', preset, db)).allowed).toBe(true);
    expect((await consume('t-refill', 'a', preset, db)).allowed).toBe(false);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await consume('t-refill', 'a', preset, db)).allowed).toBe(true);
  });

  it('allows exactly `limit` of 20 parallel consumes', async () => {
    const preset = { limit: 5, windowSeconds: 3600 };
    const results = await Promise.all(
      Array.from({ length: 20 }, () => consume('t-conc', '9.9.9.9', preset, db)),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    expect(results.filter((r) => !r.allowed)).toHaveLength(15);
  });

  it('stores only a hash of the client identifier', async () => {
    await rateLimit({ headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } }, 'login', db);
    const res = await db.execute(sql`SELECT key_hash FROM rate_limits`);
    const rows = res.rows as { key_hash: string }[];
    expect(rows.some((r) => r.key_hash === rateLimitKey('login', '203.0.113.7'))).toBe(true);
    expect(rows.some((r) => r.key_hash.includes('203.0.113.7'))).toBe(false);
  });

  it('uses the first x-forwarded-for hop, then falls back', () => {
    expect(getClientIp({ headers: { 'x-forwarded-for': ' 1.2.3.4 , 5.6.7.8' } })).toBe('1.2.3.4');
    expect(getClientIp({ headers: {}, socket: { remoteAddress: '::1' } })).toBe('::1');
    expect(getClientIp({ headers: {} })).toBe('unknown');
  });

  it('defines presets for every route', () => {
    for (const k of ['login', 'signup', 'passwordReset', 'chat', 'sos', 'default'] as const) {
      expect(RATE_LIMIT_PRESETS[k].limit).toBeGreaterThanOrEqual(1);
    }
  });
});
