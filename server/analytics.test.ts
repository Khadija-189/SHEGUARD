// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { usageEvents, users } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { maskSmallCount } from '../api/_lib/admin/analytics.ts';
import { createApp } from './index.ts';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

async function client(ip = nextIp()) {
  const jar = new Map<string, string>();
  const absorb = (res: request.Response) => {
    const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
    for (const c of Array.isArray(sc) ? sc : sc ? [sc] : []) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      jar.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
    return res;
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  absorb(await request(app).get('/api/auth/csrf').set('X-Forwarded-For', ip));
  const send = async (method: 'post' | 'put' | 'get', p: string, b?: unknown, csrf = true) =>
    absorb(
      await request(app)[method](p)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', csrf ? (jar.get('sg_csrf') ?? '') : '')
        .send((b ?? {}) as object),
    );
  return {
    post: (p: string, b: unknown, csrf = true) => send('post', p, b, csrf),
    put: (p: string, b: unknown) => send('put', p, b),
  };
}

async function signedIn(email: string, analytics?: 'granted' | 'revoked') {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  if (analytics) {
    expect((await c.put('/api/users/consents', { purpose: 'analytics', state: analytics, policyVersion: '1' })).status).toBe(200);
  }
  return c;
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);
afterAll(() => {
  process.env = originalEnv;
});

describe('POST /api/analytics/events', () => {
  it('stores allowlisted events only for users with analytics consent', async () => {
    const c = await signedIn('yes@example.com', 'granted');
    const res = await c.post('/api/analytics/events', {
      events: [{ name: 'page_view', route: 'sos' }, { name: 'sos_test_run' }],
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accepted: 2, dropped: 0 });
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'yes@example.com'));
    const rows = await db.select().from(usageEvents).where(eq(usageEvents.userId, u!.id));
    expect(rows.map((r) => r.name).sort()).toEqual(['page_view:sos', 'sos_test_run']);
    expect(Object.keys(rows[0]!).sort()).toEqual(['day', 'id', 'name', 'userId']);
  });

  it('drops events for users without consent, after revocation, and for anonymous callers', async () => {
    const none = await signedIn('none@example.com');
    expect((await none.post('/api/analytics/events', { events: [{ name: 'sos_test_run' }] })).body).toEqual({ accepted: 0, dropped: 1 });
    const revoked = await signedIn('revoked@example.com', 'granted');
    await revoked.put('/api/users/consents', { purpose: 'analytics', state: 'revoked', policyVersion: '1' });
    expect((await revoked.post('/api/analytics/events', { events: [{ name: 'journey_started' }] })).body).toEqual({ accepted: 0, dropped: 1 });
    const anon = await client();
    expect((await anon.post('/api/analytics/events', { events: [{ name: 'girl_ai_message' }, { name: 'page_view', route: 'home' }] })).body).toEqual({ accepted: 0, dropped: 2 });
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'none@example.com'));
    expect(await db.select().from(usageEvents).where(eq(usageEvents.userId, u!.id))).toHaveLength(0);
  });

  it('enforces the allowlist and rejects free text, coordinates and query strings', async () => {
    const c = await signedIn('allow@example.com', 'granted');
    const bad: unknown[] = [
      { events: [{ name: 'not_allowed' }] },
      { events: [{ name: 'sos_test_run', text: 'hello' }] },
      { events: [{ name: 'sos_test_run', lat: 1, lng: 2 }] },
      { events: [{ name: 'page_view', route: '/sos?token=abc' }] },
      { events: [] },
      { events: Array.from({ length: 21 }, () => ({ name: 'sos_test_run' })) },
      { events: [{ name: 'sos_test_run' }], extra: 1 },
    ];
    for (const b of bad) expect((await c.post('/api/analytics/events', b)).status).toBe(400);
  });

  it('requires CSRF', async () => {
    const c = await signedIn('csrf@example.com', 'granted');
    expect((await c.post('/api/analytics/events', { events: [{ name: 'sos_test_run' }] }, false)).status).toBe(403);
  });
});

describe('aggregate minimum group size', () => {
  it('shows counts below 5 as "<5"', () => {
    expect(maskSmallCount(0)).toBe('<5');
    expect(maskSmallCount(4)).toBe('<5');
    expect(maskSmallCount(5)).toBe(5);
    expect(maskSmallCount(42)).toBe(42);
  });
});
