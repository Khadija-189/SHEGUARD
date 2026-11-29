// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { auditLogs, sessions, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { createApp } from './index.js';
import { CONTENT_SECURITY_POLICY, securityHeaderValues } from './securityHeaders.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

function cookiesOf(res: request.Response): string[] {
  const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  return Array.isArray(sc) ? sc : sc ? [sc] : [];
}
function cookieValue(res: request.Response, name: string): string | undefined {
  const c = cookiesOf(res).find((x) => x.startsWith(`${name}=`));
  return c?.split(';')[0]?.slice(name.length + 1);
}

/** A browser-like client: fetches a CSRF token, keeps cookies, sends Origin. */
async function client(ip = nextIp()) {
  const jar = new Map<string, string>();
  const absorb = (res: request.Response) => {
    for (const c of cookiesOf(res)) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const name = pair!.slice(0, i);
      const val = pair!.slice(i + 1);
      if (/Max-Age=0/i.test(c) || val === '') jar.delete(name);
      else jar.set(name, val);
    }
    return res;
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  absorb(await request(app).get('/api/auth/csrf').set('X-Forwarded-For', ip));
  const post = async (path: string, body: unknown) =>
    absorb(
      await request(app)
        .post(path)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send(body as object),
    );
  const get = async (path: string) =>
    absorb(await request(app).get(path).set('X-Forwarded-For', ip).set('Cookie', cookie()));
  return { ip, jar, post, get };
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);

afterAll(() => {
  process.env = originalEnv;
});

describe('auth API', () => {
  it('signs up, sets session + csrf cookies, hashes the password, audits', async () => {
    const c = await client();
    const res = await c.post('/api/auth/signup', { email: 'New@Example.com', password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true });
    expect(cookiesOf(res).some((x) => x.startsWith('sg_session=') && /HttpOnly/i.test(x))).toBe(true);
    expect(cookiesOf(res).some((x) => x.startsWith('sg_csrf='))).toBe(true);
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'new@example.com'));
    expect(u!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(u!.passwordHash).not.toContain(PASSWORD);
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.actorId, u!.id));
    expect(logs.some((l) => l.action === 'auth.signup')).toBe(true);
    const me = await c.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('new@example.com');
  });

  it('answers a duplicate signup identically, without a session', async () => {
    const first = await client();
    const a = await first.post('/api/auth/signup', { email: 'dup@example.com', password: PASSWORD });
    const second = await client();
    const b = await second.post('/api/auth/signup', { email: 'DUP@example.com', password: 'another password 1' });
    expect(b.status).toBe(a.status);
    expect(b.body).toEqual(a.body);
    expect(cookieValue(b, 'sg_session')).toBeUndefined();
    const db = await getApiDb();
    expect(await db.select().from(users).where(eq(users.email, 'dup@example.com'))).toHaveLength(1);
  });

  it('rejects invalid signup bodies with 400', async () => {
    const c = await client();
    const res = await c.post('/api/auth/signup', { email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.fields.email).toBe('invalid_email');
  });

  it('logs in successfully and fails generically', async () => {
    const s = await client();
    await s.post('/api/auth/signup', { email: 'login@example.com', password: PASSWORD });
    const ok = await (await client()).post('/api/auth/login', { email: 'login@example.com', password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('login@example.com');
    expect(cookieValue(ok, 'sg_session')).toBeTruthy();
    const c = await client();
    const wrongPw = await c.post('/api/auth/login', { email: 'login@example.com', password: 'wrong password!' });
    const noUser = await c.post('/api/auth/login', { email: 'ghost@example.com', password: 'wrong password!' });
    expect(wrongPw.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(noUser.body).toEqual(wrongPw.body);
    expect(wrongPw.body).toEqual({ error: 'invalid_credentials' });
  });

  it('rejects suspended users with the generic error', async () => {
    const s = await client();
    await s.post('/api/auth/signup', { email: 'susp@example.com', password: PASSWORD });
    const db = await getApiDb();
    await db.update(users).set({ suspendedAt: new Date() }).where(eq(users.email, 'susp@example.com'));
    const res = await (await client()).post('/api/auth/login', { email: 'susp@example.com', password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'invalid_credentials' });
  });

  it('rate limits login with 429 and Retry-After', async () => {
    const c = await client();
    const statuses: number[] = [];
    let last: request.Response | undefined;
    for (let i = 0; i < 7; i++) {
      last = await c.post('/api/auth/login', { email: 'rl@example.com', password: 'wrong password!' });
      statuses.push(last.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses[6]).toBe(429);
    expect(Number(last!.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('rejects state-changing requests without a valid CSRF token or origin', async () => {
    const ip = nextIp();
    const body = { email: 'csrf@example.com', password: PASSWORD };
    const noToken = await request(app).post('/api/auth/signup').set('X-Forwarded-For', ip).set('Origin', ORIGIN).send(body);
    expect(noToken.status).toBe(403);
    expect(noToken.body).toEqual({ error: 'csrf_failed' });
    const mismatch = await request(app)
      .post('/api/auth/signup')
      .set('X-Forwarded-For', ip)
      .set('Origin', ORIGIN)
      .set('Cookie', 'sg_csrf=aaa')
      .set('x-csrf-token', 'bbb')
      .send(body);
    expect(mismatch.status).toBe(403);
    const c = await client(ip);
    const badOrigin = await request(app)
      .post('/api/auth/signup')
      .set('X-Forwarded-For', ip)
      .set('Cookie', `sg_csrf=${c.jar.get('sg_csrf')}`)
      .set('x-csrf-token', c.jar.get('sg_csrf')!)
      .send(body);
    expect(badOrigin.status).toBe(403);
    const db = await getApiDb();
    expect(await db.select().from(users).where(eq(users.email, 'csrf@example.com'))).toHaveLength(0);
  });

  it('logs out: revokes the session and clears cookies', async () => {
    const c = await client();
    await c.post('/api/auth/signup', { email: 'out@example.com', password: PASSWORD });
    const session = c.jar.get('sg_session')!;
    const res = await c.post('/api/auth/logout', {});
    expect(res.status).toBe(200);
    expect(cookiesOf(res).some((x) => x.startsWith('sg_session=;') && /Max-Age=0/.test(x))).toBe(true);
    const stale = await request(app).get('/api/auth/me').set('Cookie', `sg_session=${session}`);
    expect(stale.status).toBe(401);
    const db = await getApiDb();
    expect(await db.select().from(sessions)).not.toContainEqual(expect.objectContaining({ tokenHash: session }));
  });

  it('me returns 401 without a session', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'unauthenticated' });
  });
});

describe('auth API without a database', () => {
  it('returns 503 database_not_configured on every auth endpoint', async () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const a = createApp({ allowedOrigins: [ORIGIN] });
      for (const [method, path] of [
        ['get', '/api/auth/csrf'],
        ['get', '/api/auth/me'],
        ['post', '/api/auth/signup'],
        ['post', '/api/auth/login'],
        ['post', '/api/auth/logout'],
      ] as const) {
        const res = await request(a)[method](path).set('Origin', ORIGIN).send({});
        expect(res.status, path).toBe(503);
        expect(res.body).toEqual({ error: 'database_not_configured' });
      }
    } finally {
      process.env.DATABASE_URL = saved;
    }
  });
});

describe('security headers', () => {
  it('sets the headers on API responses', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBeTruthy();
    expect(res.headers['permissions-policy']).toContain('geolocation=(self)');
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('has no unsafe-eval and adds HSTS only in production', () => {
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-eval');
    expect(CONTENT_SECURITY_POLICY).toContain("connect-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain('img-src \'self\' data: blob:');
    expect(securityHeaderValues(true)['Strict-Transport-Security']).toBeTruthy();
  });

  it('vercel.json static headers match the Express headers', () => {
    const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
    const rule = cfg.headers.find((h: { source: string }) => h.source === '/(.*)');
    const got = Object.fromEntries(rule.headers.map((h: { key: string; value: string }) => [h.key, h.value]));
    expect(got).toEqual(securityHeaderValues(true));
  });
});
