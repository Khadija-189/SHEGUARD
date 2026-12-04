// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { cronRuns } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { createApp } from './index.js';

const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = 'http://localhost:5173';
  await getApiDb();
  app = createApp({ allowedOrigins: ['http://localhost:5173'] });
}, 90000);
afterAll(() => {
  process.env = originalEnv;
});

describe('GET /api/cron/status', () => {
  it('requires a session', async () => {
    const res = await request(app).get('/api/cron/status');
    expect(res.status).toBe(401);
  });

  it('reports scheduler state on /api/health from CRON_SECRET only', async () => {
    delete process.env.CRON_SECRET;
    expect((await request(app).get('/api/health')).body.scheduler).toBe('not_configured');
    process.env.CRON_SECRET = 'shh-secret';
    const res = await request(app).get('/api/health');
    expect(res.body.scheduler).toBe('configured');
    expect(res.text).not.toContain('shh-secret');
    expect(Object.keys(res.body.services)).toHaveLength(9);
  });

  it('returns only the last run time and outcome to a signed-in user', async () => {
    const ip = '10.77.0.1';
    const csrf = await request(app).get('/api/auth/csrf').set('X-Forwarded-For', ip);
    const jar = new Map<string, string>();
    for (const c of csrf.headers['set-cookie'] as unknown as string[]) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      jar.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const signup = await request(app)
      .post('/api/auth/signup')
      .set('X-Forwarded-For', ip)
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', cookie())
      .set('x-csrf-token', jar.get('sg_csrf') ?? '')
      .send({ email: 'status@example.com', password: 'correct horse battery' });
    expect(signup.status).toBe(201);
    for (const c of signup.headers['set-cookie'] as unknown as string[]) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      jar.set(pair!.slice(0, i), pair!.slice(i + 1));
    }
    const get = () => request(app).get('/api/cron/status').set('X-Forwarded-For', ip).set('Cookie', cookie());
    const none = await get();
    expect(none.status).toBe(200);
    expect(none.body).toEqual({ lastRunAt: null, outcome: null });

    const db = await getApiDb();
    const finished = new Date('2025-03-01T03:00:05.000Z');
    await db.insert(cronRuns).values({ job: 'check-ins', startedAt: new Date('2025-03-01T03:00:00.000Z'), finishedAt: finished, outcome: 'ok', missedCount: 4, notifiedCount: 2, failedCount: 1 });
    const res = await get();
    expect(res.body).toEqual({ lastRunAt: finished.toISOString(), outcome: 'ok' });
  });
});
