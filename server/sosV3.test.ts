// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { emergencyEvents, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { setPushProvider, type PushPayload, type PushProvider, type PushSendResult, type PushTarget } from '../api/_lib/providers/notification.js';
import { alertTokenFor, LOCATION_MIN_INTERVAL_MS } from '../api/_lib/sos/events.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

async function client() {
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
  absorb(await request(app).get('/api/auth/csrf').set('X-Forwarded-For', nextIp()));
  const send = async (method: 'post' | 'patch' | 'put', path: string, body?: unknown) =>
    absorb(
      await request(app)
        [method](path)
        .set('X-Forwarded-For', nextIp())
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  return {
    post: (p: string, b?: unknown) => send('post', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    get: async (p: string) => absorb(await request(app).get(p).set('X-Forwarded-For', nextIp()).set('Cookie', cookie())),
  };
}
const pub = { get: (p: string) => request(app).get(p).set('X-Forwarded-For', nextIp()) };

class FakePush implements PushProvider {
  readonly configured = true;
  sent: { target: PushTarget; payload: PushPayload }[] = [];
  async send(target: PushTarget, payload: PushPayload): Promise<PushSendResult> {
    this.sent.push({ target, payload });
    return { status: 'accepted', httpStatus: 201 };
  }
}
let n = 0;
const sub = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/v3-${++n}-${Math.random().toString(36).slice(2)}`,
  keys: { p256dh: 'BP-test-key-p256dh-0123456789', auth: 'auth-secret-0123' },
});
let emailN = 0;
async function user(displayName?: string) {
  const email = `v3-${emailN++}@example.com`;
  const c = await client();
  const res = await c.post('/api/auth/signup', { email, password: PASSWORD, ...(displayName ? { displayName } : {}) });
  expect(res.status).toBe(201);
  const [u] = await (await getApiDb()).select().from(users).where(eq(users.email, email));
  return { c, id: u!.id };
}
type U = Awaited<ReturnType<typeof user>>;
async function guardian(u: U) {
  const inv = await u.c.post('/api/guardians/invites', { ownerName: 'Aisha' });
  const token = (inv.body.inviteUrl as string).split('/guardian/')[1]!;
  const acc = await request(app).post(`/api/guardians/invite/${token}/accept`).set('X-Forwarded-For', nextIp()).set('Origin', ORIGIN).send({ subscription: sub(), label: 'Sara' });
  expect(acc.status).toBe(201);
}
async function event(u: U, over: Record<string, unknown> = {}) {
  const res = await u.c.post('/api/sos', { mode: 'real', locationConsent: true, lat: 33.6, lng: 73.0, accuracy: 12, battery: 55, message: 'help', contactIds: [], ...over });
  expect(res.status).toBe(201);
  return res.body.event.id as string;
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  delete process.env.TWILIO_ACCOUNT_SID;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);
afterEach(() => setPushProvider(undefined));
afterAll(() => {
  process.env = originalEnv;
});

describe('display name', () => {
  it('is stored from signup, validated to 60 characters and editable, and used in the push title', async () => {
    const u = await user('Aisha Test');
    expect((await u.c.get('/api/auth/me')).body.user.displayName).toBe('Aisha Test');
    expect((await u.c.patch('/api/users/profile', { displayName: 'x'.repeat(61) })).status).toBe(400);
    expect((await u.c.patch('/api/users/profile', { phone: 'abc' })).status).toBe(400);
    const ok = await u.c.patch('/api/users/profile', { displayName: 'Aisha Khan', phone: '+92 300 1234567' });
    expect(ok.body).toEqual({ displayName: 'Aisha Khan', phone: '+923001234567' });
    await guardian(u);
    const fake = new FakePush();
    setPushProvider(fake);
    const id = await event(u);
    expect((await u.c.post(`/api/sos/${id}/notify`)).status).toBe(200);
    expect(fake.sent[0]!.payload.title).toBe('SOS from Aisha Khan');
    expect(fake.sent[0]!.payload.data.alertUrl).toBe(`/alert/${alertTokenFor(id)}`);
  });

  it('falls back to the name on the invite when no display name is set', async () => {
    const u = await user();
    await guardian(u);
    const fake = new FakePush();
    setPushProvider(fake);
    const id = await event(u);
    await u.c.post(`/api/sos/${id}/notify`);
    expect(fake.sent[0]!.payload.title).toBe('SOS from Aisha');
  });

  it('is included in the export and restored by an import into an empty account', async () => {
    const a = await user('Aisha Export');
    const exported = await a.c.get('/api/users/export');
    expect(exported.body.account.displayName).toBe('Aisha Export');
    const b = await user();
    const imp = await b.c.post('/api/users/import', exported.body);
    expect(imp.status).toBe(201);
    expect((await b.c.get('/api/auth/me')).body.user.displayName).toBe('Aisha Export');
    // An existing name is never overwritten by a file.
    const c = await user('Keep Me');
    await c.c.post('/api/users/import', exported.body);
    expect((await c.c.get('/api/auth/me')).body.user.displayName).toBe('Keep Me');
  });
});

describe('delayed alerts', () => {
  it('uses the time she pressed SOS and says it was delayed', async () => {
    const u = await user('Aisha Test');
    await guardian(u);
    const fake = new FakePush();
    setPushProvider(fake);
    const occurredAt = new Date(Date.now() - 10 * 60_000);
    const id = await event(u, { occurredAt: occurredAt.toISOString() });
    await u.c.post(`/api/sos/${id}/notify`);
    const p = fake.sent[0]!.payload;
    expect(p.title).toMatch(/^SOS from Aisha Test \(sent at \d\d:\d\d UTC – delayed, no signal\)$/);
    expect(p.data.delayed).toBe(true);
    expect(p.data.time).toBe(occurredAt.toISOString());
  });

  it('is not marked delayed when sent right away, and ignores an occurredAt in the future', async () => {
    const u = await user('Aisha Test');
    await guardian(u);
    const fake = new FakePush();
    setPushProvider(fake);
    const id = await event(u, { occurredAt: new Date().toISOString() });
    await u.c.post(`/api/sos/${id}/notify`);
    expect(fake.sent[0]!.payload.title).toBe('SOS from Aisha Test');
    const future = await event(u, { occurredAt: new Date(Date.now() + 3_600_000).toISOString() });
    const [row] = await (await getApiDb()).select().from(emergencyEvents).where(eq(emergencyEvents.id, future));
    expect(row!.occurredAt).toBeNull();
  });
});

describe("I'm safe", () => {
  it('cancels the event and sends exactly one follow-up to the guardians that were alerted', async () => {
    const u = await user('Aisha Test');
    await guardian(u);
    const fake = new FakePush();
    setPushProvider(fake);
    const id = await event(u);
    await u.c.post(`/api/sos/${id}/notify`);
    expect(fake.sent).toHaveLength(1);
    const res = await u.c.patch(`/api/sos/${id}`, { status: 'cancelled' });
    expect(res.status).toBe(200);
    expect(res.body.event.status).toBe('cancelled');
    expect(fake.sent).toHaveLength(2);
    expect(fake.sent[1]!.payload.title).toBe('Aisha Test is safe now');
    expect(fake.sent[1]!.payload.body).toBe('Aisha Test is safe now. The SOS alert was cancelled.');
    expect(fake.sent[1]!.payload.data.kind).toBe('safe');
    // Repeating it does not alert anyone again.
    await u.c.patch(`/api/sos/${id}`, { status: 'cancelled' });
    expect(fake.sent).toHaveLength(2);
    // A cancelled event cannot be notified afterwards.
    expect((await u.c.post(`/api/sos/${id}/notify`)).status).toBe(409);
  });

  it('sends no follow-up for a test event or an alert nobody received', async () => {
    const u = await user('Aisha Test');
    await guardian(u);
    const fake = new FakePush();
    setPushProvider(fake);
    const test = await event(u, { mode: 'test' });
    await u.c.patch(`/api/sos/${test}`, { status: 'cancelled' });
    const never = await event(u);
    await u.c.patch(`/api/sos/${never}`, { status: 'cancelled' });
    expect(fake.sent).toHaveLength(0);
  });
});

describe('PATCH /api/sos/:id/location', () => {
  it('updates the live position for the owner and is rate limited', async () => {
    const u = await user('Aisha Test');
    const id = await event(u);
    const first = await u.c.patch(`/api/sos/${id}/location`, { lat: 33.7, lng: 73.1, accuracy: 8, battery: 50 });
    expect(first.status).toBe(200);
    const second = await u.c.patch(`/api/sos/${id}/location`, { lat: 33.8, lng: 73.2 });
    expect(second.status).toBe(429);
    expect(second.headers['retry-after']).toBeDefined();
    // After the minimum interval another update is accepted.
    await (await getApiDb())
      .update(emergencyEvents)
      .set({ locationUpdatedAt: new Date(Date.now() - LOCATION_MIN_INTERVAL_MS - 1000) })
      .where(eq(emergencyEvents.id, id));
    expect((await u.c.patch(`/api/sos/${id}/location`, { lat: 33.8, lng: 73.2 })).status).toBe(200);
  });

  it('is owner only, needs location consent and a real active event', async () => {
    const a = await user('A');
    const b = await user('B');
    const id = await event(a);
    expect((await b.c.patch(`/api/sos/${id}/location`, { lat: 1, lng: 1 })).status).toBe(404);
    const noConsent = await event(a, { locationConsent: false, lat: undefined, lng: undefined });
    expect((await a.c.patch(`/api/sos/${noConsent}/location`, { lat: 1, lng: 1 })).body.error).toBe('location_consent_required');
    const test = await event(a, { mode: 'test' });
    expect((await a.c.patch(`/api/sos/${test}/location`, { lat: 1, lng: 1 })).status).toBe(409);
    await a.c.patch(`/api/sos/${id}`, { status: 'cancelled' });
    expect((await a.c.patch(`/api/sos/${id}/location`, { lat: 1, lng: 1 })).body.error).toBe('event_not_active');
    expect((await request(app).patch(`/api/sos/${id}/location`).set('Origin', ORIGIN).send({ lat: 1, lng: 1 })).status).toBe(403);
  });

  it('stops after the alert has been active for an hour', async () => {
    const u = await user('A');
    const id = await event(u);
    await (await getApiDb()).update(emergencyEvents).set({ createdAt: new Date(Date.now() - 61 * 60_000) }).where(eq(emergencyEvents.id, id));
    expect((await u.c.patch(`/api/sos/${id}/location`, { lat: 1, lng: 1 })).body.error).toBe('event_not_active');
  });
});

describe('GET /api/alerts/:token (guardian live page)', () => {
  it('shows only that event: name, status, position, battery, optional phone; no cookies needed; noindex', async () => {
    const u = await user('Aisha Test');
    await u.c.patch('/api/users/profile', { phone: '03001234567' });
    const id = await event(u);
    await u.c.patch(`/api/sos/${id}/location`, { lat: 33.7, lng: 73.1, accuracy: 9, battery: 41 });
    const res = await pub.get(`/api/alerts/${alertTokenFor(id)}`);
    expect(res.status).toBe(200);
    expect(res.headers['x-robots-tag']).toContain('noindex');
    expect(res.body).toMatchObject({ name: 'Aisha Test', status: 'active', lat: 33.7, lng: 73.1, battery: 41, phone: '+923001234567' });
    expect(res.body.mapUrl).toBe('https://www.google.com/maps?q=33.7,73.1');
    expect(Object.keys(res.body).sort()).toEqual(['accuracy', 'battery', 'expiresAt', 'lat', 'lng', 'mapUrl', 'name', 'phone', 'startedAt', 'status', 'updatedAt']);
    await u.c.patch(`/api/sos/${id}`, { status: 'cancelled' });
    expect((await pub.get(`/api/alerts/${alertTokenFor(id)}`)).body.status).toBe('safe');
  });

  it('stores only a hash, and unknown, expired, test and malformed tokens look the same (404)', async () => {
    const u = await user('Aisha Test');
    const id = await event(u);
    const token = alertTokenFor(id);
    const [row] = await (await getApiDb()).select().from(emergencyEvents).where(eq(emergencyEvents.id, id));
    expect(JSON.stringify(row)).not.toContain(token);
    expect((await pub.get(`/api/alerts/${'A'.repeat(43)}`)).status).toBe(404);
    expect((await pub.get('/api/alerts/short')).status).toBe(404);
    expect((await pub.get(`/api/alerts/${id}`)).status).toBe(404);
    const testId = await event(u, { mode: 'test' });
    expect((await pub.get(`/api/alerts/${alertTokenFor(testId)}`)).status).toBe(404);
    await (await getApiDb()).update(emergencyEvents).set({ alertTokenExpiresAt: new Date(Date.now() - 1000) }).where(eq(emergencyEvents.id, id));
    expect((await pub.get(`/api/alerts/${token}`)).status).toBe(404);
  });

  it('hides coordinates when the alert was created without location consent', async () => {
    const u = await user('Aisha Test');
    const id = await event(u, { locationConsent: false, lat: undefined, lng: undefined });
    const res = await pub.get(`/api/alerts/${alertTokenFor(id)}`);
    expect(res.body.lat).toBeNull();
    expect(res.body.mapUrl).toBeNull();
  });
});
