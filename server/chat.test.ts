// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { plans, subscriptions, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { createLlmClient } from './llmClient.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const KEY = 'sk-route-secret';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let mode: 'ok' | '401' | '429' = 'ok';
const fetchImpl = (async () => {
  if (mode === '401') return new Response(`bad key ${KEY}`, { status: 401 });
  if (mode === '429') return new Response('slow down', { status: 429, headers: { 'retry-after': '7' } });
  return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 });
}) as unknown as typeof fetch;
const body = { messages: [{ role: 'user', content: 'hello' }] };

function absorb(jar: Map<string, string>, res: request.Response) {
  const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  for (const c of Array.isArray(sc) ? sc : sc ? [sc] : []) {
    const [pair] = c.split(';');
    const i = pair!.indexOf('=');
    jar.set(pair!.slice(0, i), pair!.slice(i + 1));
  }
}

async function signedInCookie(ip: string, email: string) {
  const jar = new Map<string, string>();
  absorb(jar, await request(app).get('/api/auth/csrf').set('X-Forwarded-For', ip));
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await request(app)
    .post('/api/auth/signup')
    .set('X-Forwarded-For', ip)
    .set('Origin', ORIGIN)
    .set('Cookie', cookie())
    .set('x-csrf-token', jar.get('sg_csrf') ?? '')
    .send({ email, password: 'correct horse battery' });
  expect(res.status).toBe(201);
  absorb(jar, res);
  return cookie();
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN], llm: createLlmClient({ apiKey: KEY, model: 'm', fetchImpl, retryDelayMs: 1 }) });
}, 90000);
afterAll(() => {
  process.env = { ...originalEnv };
});

describe('POST /api/chat errors and limits', () => {
  it('maps provider 401 to 502 ai_unavailable with no secrets', async () => {
    mode = '401';
    const res = await request(app).post('/api/chat').set('X-Forwarded-For', '10.9.0.1').send(body);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: 'ai_unavailable' });
    expect(res.text).not.toContain(KEY);
  });

  it('maps provider 429 to 429 ai_rate_limited with Retry-After', async () => {
    mode = '429';
    const res = await request(app).post('/api/chat').set('X-Forwarded-For', '10.9.0.2').send(body);
    expect(res.status).toBe(429);
    expect(res.body.error).toBe('ai_rate_limited');
    expect(res.headers['retry-after']).toBe('7');
  });

  it('reports ai_not_configured with the null provider', async () => {
    const a = createApp({ allowedOrigins: [ORIGIN], llm: createLlmClient({}) });
    const res = await request(a).post('/api/chat').send(body);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'ai_not_configured' });
  });

  it('limits a signed-in user per user id, not per IP, with Retry-After', async () => {
    mode = 'ok';
    const cookie = await signedInCookie('10.9.1.1', 'chatlimit@example.com');
    // Premium (200/day) keeps the daily plan limit out of the way, so only the per-minute user limit (20) can trigger 429.
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'chatlimit@example.com'));
    const [premium] = await db.select().from(plans).where(eq(plans.name, 'Premium'));
    await db.insert(subscriptions).values({ userId: u!.id, planId: premium!.id });
    const statuses: number[] = [];
    let last: request.Response | undefined;
    for (let i = 0; i < 21; i++) {
      // A different IP each time: only the user key can trigger the limit.
      last = await request(app).post('/api/chat').set('X-Forwarded-For', `10.9.2.${i + 1}`).set('Cookie', cookie).send(body);
      statuses.push(last.status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
    expect(last!.body.error).toBe('rate_limited');
    expect(Number(last!.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('keeps per-IP limits for anonymous users', async () => {
    mode = 'ok';
    let status = 0;
    for (let i = 0; i < 21; i++) status = (await request(app).post('/api/chat').set('X-Forwarded-For', '10.9.3.1').send(body)).status;
    expect(status).toBe(429);
  });
});
