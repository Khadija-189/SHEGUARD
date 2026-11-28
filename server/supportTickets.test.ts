// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { supportTickets } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { createApp } from './index.ts';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
  return {
    post: async (p: string, b: unknown, opts: { csrf?: boolean } = {}) =>
      absorb(
        await request(app)
          .post(p)
          .set('X-Forwarded-For', ip)
          .set('Origin', ORIGIN)
          .set('Cookie', cookie())
          .set('x-csrf-token', opts.csrf === false ? '' : (jar.get('sg_csrf') ?? ''))
          .send(b as object),
      ),
    get: async (p: string) => absorb(await request(app).get(p).set('X-Forwarded-For', ip).set('Cookie', cookie())),
  };
}

async function signedIn(email: string) {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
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

describe('support tickets (signed in)', () => {
  it('requires a session', async () => {
    const c = await client();
    expect((await c.get('/api/support-tickets')).status).toBe(401);
    expect((await c.post('/api/support-tickets', { subject: 's', message: 'm' })).status).toBe(401);
  });

  it('rejects a missing CSRF token', async () => {
    const c = await signedIn('csrf@example.com');
    const r = await c.post('/api/support-tickets', { subject: 's', message: 'm' }, { csrf: false });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('csrf_failed');
  });

  it('creates tickets and shows each user only their own', async () => {
    const a = await signedIn('a@example.com');
    const b = await signedIn('b@example.com');
    const created = await a.post('/api/support-tickets', { subject: 'Help', message: 'Secret A' });
    expect(created.status).toBe(201);
    expect(created.body.ticket.status).toBe('open');
    const id = created.body.ticket.id as string;
    expect((await a.get('/api/support-tickets')).body.tickets.map((t: { id: string }) => t.id)).toEqual([id]);
    expect((await b.get('/api/support-tickets')).body.tickets).toEqual([]);
    expect((await a.get(`/api/support-tickets/${id}`)).status).toBe(200);
    expect((await b.get(`/api/support-tickets/${id}`)).status).toBe(404);
    expect((await a.get('/api/support-tickets/not-a-uuid')).status).toBe(404);
  });

  it('validates and length-limits input', async () => {
    const a = await signedIn('len@example.com');
    expect((await a.post('/api/support-tickets', { subject: '', message: 'm' })).status).toBe(400);
    expect((await a.post('/api/support-tickets', { subject: 's', message: 'x'.repeat(2001) })).status).toBe(400);
    expect((await a.post('/api/support-tickets', { subject: 's'.repeat(151), message: 'm' })).status).toBe(400);
    expect((await a.post('/api/support-tickets', { subject: 's', message: 'm', userId: 'x' })).status).toBe(400);
  });
});

describe('POST /api/contact (public)', () => {
  const valid = { email: 'Visitor@Example.com', message: 'Hello there', website: '' };

  it('creates an anonymous ticket and never echoes input', async () => {
    const c = await client();
    const r = await c.post('/api/contact', valid);
    expect(r.status).toBe(201);
    expect(r.body.ok).toBe(true);
    expect(r.body.ticketReference).toMatch(/^SG-[0-9A-F]{8}$/);
    expect(JSON.stringify(r.body)).not.toMatch(/hello there|visitor/i);
    const db = await getApiDb();
    const all = await db.select().from(supportTickets);
    const t = all.find((x) => x.body.includes('Hello there'));
    expect(t?.userId).toBeNull();
    expect(t?.body).toContain('visitor@example.com');
  });

  it('requires CSRF', async () => {
    const c = await client();
    expect((await c.post('/api/contact', valid, { csrf: false })).status).toBe(403);
  });

  it('validates email and message', async () => {
    const c = await client();
    const r = await c.post('/api/contact', { email: 'nope', message: '' });
    expect(r.status).toBe(400);
    expect(r.body.fields.email).toBeDefined();
    expect(JSON.stringify(r.body)).not.toContain('nope');
  });

  it('answers success for the honeypot but stores nothing', async () => {
    const c = await client();
    const r = await c.post('/api/contact', { ...valid, message: 'BOT-MESSAGE', website: 'http://spam' });
    expect(r.status).toBe(201);
    const db = await getApiDb();
    expect((await db.select().from(supportTickets)).some((t) => t.body.includes('BOT-MESSAGE'))).toBe(false);
  });

  it('rate limits per IP', async () => {
    const c = await client();
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await c.post('/api/contact', valid)).status);
    expect(codes.slice(0, 3)).toEqual([201, 201, 201]);
    expect(codes[4]).toBe(429);
  });
});

describe('without a database', () => {
  it('answers 503 database_not_configured', async () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const c = await client();
      const r = await c.post('/api/contact', { email: 'a@b.co', message: 'hi' });
      expect(r.status).toBe(503);
      expect(r.body.error).toBe('database_not_configured');
      expect((await c.get('/api/support-tickets')).status).toBe(503);
    } finally {
      process.env.DATABASE_URL = saved;
    }
  });
});
