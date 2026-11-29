// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { plans, usageCounters, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { refundAiMessage, tryConsumeAiMessage } from '../api/_lib/plans/usage.js';
import { createLlmClient } from './llmClient.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let fail = false;
const fetchImpl = (async () => {
  if (fail) return new Response('boom', { status: 500 });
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
async function signedIn(ip: string, email: string) {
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
  return { cookie: cookie(), csrf: jar.get('sg_csrf') ?? '' };
}
const chat = (c: { cookie: string }, ip: string) =>
  request(app).post('/api/chat').set('X-Forwarded-For', ip).set('Cookie', c.cookie).send(body);

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN], llm: createLlmClient({ apiKey: 'sk-x', model: 'm', fetchImpl, retryDelayMs: 1 }) });
}, 90000);
afterAll(() => {
  process.env = { ...originalEnv };
});

describe('plan seeding', () => {
  it('migration seeds Free, Premium and Organization exactly once', async () => {
    const db = await getApiDb();
    const rows = await db.select().from(plans);
    expect(rows.map((r) => r.name).sort()).toEqual(['Free', 'Organization', 'Premium']);
    const free = rows.find((r) => r.name === 'Free')!;
    expect([free.girlAiDailyLimit, free.maxContacts]).toEqual([20, 5]);
  });
});

describe('daily Girl AI limit', () => {
  it('returns 429 plan_limit_reached when the daily limit is used up, and /plan reports usage', async () => {
    const db = await getApiDb();
    await db.update(plans).set({ girlAiDailyLimit: 2 }).where(eq(plans.name, 'Free'));
    const c = await signedIn('10.20.0.1', 'limit1@example.com');
    expect((await chat(c, '10.20.0.1')).status).toBe(200);
    expect((await chat(c, '10.20.0.1')).status).toBe(200);
    const over = await chat(c, '10.20.0.1');
    expect(over.status).toBe(429);
    expect(over.body.error).toBe('plan_limit_reached');
    expect(over.body.limit).toBe(2);
    expect(new Date(over.body.resetsAt).getTime()).toBeGreaterThan(Date.now());
    const plan = await request(app).get('/api/users/plan').set('Cookie', c.cookie);
    expect(plan.body).toMatchObject({ plan: 'Free', girlAiDailyLimit: 2, girlAiUsedToday: 2, billingStatus: 'Planned – not implemented' });
  });

  it('does not count failed provider calls', async () => {
    const c = await signedIn('10.20.0.2', 'limit2@example.com');
    fail = true;
    for (let i = 0; i < 3; i++) expect((await chat(c, '10.20.0.2')).status).toBe(502);
    fail = false;
    expect((await chat(c, '10.20.0.2')).status).toBe(200);
    expect((await chat(c, '10.20.0.2')).status).toBe(200);
    expect((await chat(c, '10.20.0.2')).status).toBe(429);
  });

  it('does not limit anonymous users by plan', async () => {
    const res = await request(app).post('/api/chat').set('X-Forwarded-For', '10.20.0.3').send(body);
    expect(res.status).toBe(200);
  });

  it('resets per UTC day and refund never goes below zero', async () => {
    const db = await getApiDb();
    const [u] = await db.select({ id: users.id }).from(users).limit(1);
    const day1 = new Date('2030-01-01T23:59:00Z');
    const day2 = new Date('2030-01-02T00:01:00Z');
    expect(await tryConsumeAiMessage(db, u!.id, 1, day1)).toBe(true);
    expect(await tryConsumeAiMessage(db, u!.id, 1, day1)).toBe(false);
    expect(await tryConsumeAiMessage(db, u!.id, 1, day2)).toBe(true);
    await refundAiMessage(db, u!.id, day2);
    await refundAiMessage(db, u!.id, day2);
    const rows = await db.select().from(usageCounters).where(eq(usageCounters.day, '2030-01-02'));
    expect(rows[0]!.count).toBe(0);
    expect(await tryConsumeAiMessage(db, u!.id, 0, day2)).toBe(false);
  });
});

describe('contacts plan limit', () => {
  it('returns 409 plan_limit_reached beyond the plan contact limit', async () => {
    const c = await signedIn('10.20.0.4', 'limit3@example.com');
    let last: request.Response | undefined;
    for (let i = 0; i < 6; i++) {
      last = await request(app)
        .post('/api/contacts')
        .set('X-Forwarded-For', '10.20.0.4')
        .set('Origin', ORIGIN)
        .set('Cookie', c.cookie)
        .set('x-csrf-token', c.csrf)
        .send({ name: `C${i}`, phone: `+1555123000${i}` });
      if (i < 5) expect(last.status).toBe(201);
    }
    expect(last!.status).toBe(409);
    expect(last!.body.error).toBe('plan_limit_reached');
  });
});
