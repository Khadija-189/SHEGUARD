// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { guardianLinks, notificationDeliveries, pushSubscriptions, trustedContacts, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import {
  WebPushProvider,
  isAllowedPushEndpoint,
  setPushProvider,
  type PushPayload,
  type PushProvider,
  type PushSendResult,
  type PushTarget,
  type WebPushSender,
} from '../api/_lib/providers/notification.js';
import { inviteTokenHash } from '../api/_lib/guardians/links.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
  const send = async (method: 'post' | 'delete', path: string, body?: unknown) =>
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
    del: (p: string) => send('delete', p),
    get: async (p: string) => absorb(await request(app).get(p).set('X-Forwarded-For', nextIp()).set('Cookie', cookie())),
  };
}
/** Public (guardian) caller: no cookies, no CSRF. */
const pub = {
  get: (p: string) => request(app).get(p).set('X-Forwarded-For', nextIp()),
  post: (p: string, b: unknown) => request(app).post(p).set('X-Forwarded-For', nextIp()).set('Origin', ORIGIN).send(b as object),
};
async function signedUp(email: string) {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  const db = await getApiDb();
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id };
}

class FakePush implements PushProvider {
  readonly configured = true;
  sent: { target: PushTarget; payload: PushPayload }[] = [];
  constructor(private readonly result: (t: PushTarget) => PushSendResult = () => ({ status: 'accepted', httpStatus: 201 })) {}
  async send(target: PushTarget, payload: PushPayload) {
    this.sent.push({ target, payload });
    return this.result(target);
  }
}

let n = 0;
const sub = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/device-${++n}-${Math.random().toString(36).slice(2)}`,
  keys: { p256dh: 'BP-test-key-p256dh-0123456789', auth: 'auth-secret-0123' },
});
type Who = Awaited<ReturnType<typeof signedUp>>;
let a: Who;
let b: Who;

async function invite(who: Who, contactId?: string) {
  const res = await who.c.post('/api/guardians/invites', { contactId, ownerName: 'Aisha Khan' });
  expect(res.status).toBe(201);
  const token = (res.body.inviteUrl as string).split('/guardian/')[1]!;
  return { token, id: res.body.id as string, url: res.body.inviteUrl as string };
}
async function linked(who: Who, contactId?: string) {
  const inv = await invite(who, contactId);
  const s = sub();
  const acc = await pub.post(`/api/guardians/invite/${inv.token}/accept`, { subscription: s, label: 'Sara' });
  expect(acc.status).toBe(201);
  return { ...inv, sub: s, secret: acc.body.unsubscribeSecret as string };
}
async function event(who: Who, mode: 'real' | 'test') {
  const res = await who.c.post('/api/sos', { mode, locationConsent: true, lat: 33.6, lng: 73.0, message: 'help', contactIds: [] });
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
  a = await signedUp('gd-a@example.com');
  b = await signedUp('gd-b@example.com');
}, 90000);
afterEach(() => setPushProvider(undefined));
afterAll(() => {
  process.env = originalEnv;
});

describe('WebPushProvider', () => {
  const target: PushTarget = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'k', auth: 'a' };
  const payload: PushPayload = { title: 'SOS from A', body: 'b', data: { mapUrl: null, time: 't', eventId: 'e' } };
  const make = (sender: WebPushSender) => new WebPushProvider({ subject: 'mailto:a@example.com', publicKey: 'p', privateKey: 'q', sender });
  it('maps 201/202 to accepted and never to a delivered state', async () => {
    expect(await make(async () => ({ statusCode: 201 })).send(target, payload)).toEqual({ status: 'accepted', httpStatus: 201 });
    expect((await make(async () => ({ statusCode: 202 })).send(target, payload)).status).toBe('accepted');
    expect((await make(async () => ({ statusCode: 200 })).send(target, payload)).status).toBe('failed');
  });
  it('maps 404/410 to gone and other errors to failed', async () => {
    const err = (statusCode: number): WebPushSender => async () => {
      throw Object.assign(new Error('x'), { statusCode });
    };
    expect((await make(err(410)).send(target, payload)).status).toBe('gone');
    expect((await make(err(404)).send(target, payload)).status).toBe('gone');
    expect((await make(err(500)).send(target, payload)).status).toBe('failed');
    expect((await make(async () => Promise.reject(new Error('net'))).send(target, payload)).status).toBe('failed');
  });
  it('loads web-push the way the provider imports it (named export under Node ESM)', async () => {
    const m = await import('web-push');
    expect(typeof m.sendNotification).toBe('function');
  });
  it('only allows known push service hosts', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://evil.example.com/abc')).toBe(false);
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.com/abc')).toBe(false);
  });
});

describe('guardian invites', () => {
  it('requires a session to create an invite', async () => {
    const anon = await client();
    expect((await anon.post('/api/guardians/invites', {})).status).toBe(401);
    expect((await request(app).post('/api/guardians/invites').set('Origin', ORIGIN).send({})).status).toBe(403);
  });
  it('stores only the token hash, reports the first name, and is single use', async () => {
    const inv = await invite(a);
    const db = await getApiDb();
    const rows = await db.select().from(guardianLinks).where(eq(guardianLinks.userId, a.id));
    const row = rows.find((r) => r.id === inv.id)!;
    expect(row.inviteTokenHash).toBe(inviteTokenHash(inv.token));
    expect(JSON.stringify(row)).not.toContain(inv.token);
    const info = await pub.get(`/api/guardians/invite/${inv.token}`);
    expect(info.body).toEqual({ valid: true, ownerName: 'Aisha' });
    const s = sub();
    const first = await pub.post(`/api/guardians/invite/${inv.token}/accept`, { subscription: s });
    expect(first.status).toBe(201);
    expect(typeof first.body.unsubscribeSecret).toBe('string');
    const second = await pub.post(`/api/guardians/invite/${inv.token}/accept`, { subscription: sub() });
    expect(second.status).toBe(410);
    expect((await pub.get(`/api/guardians/invite/${inv.token}`)).body).toEqual({ valid: false, reason: 'used' });
    // Endpoint and keys are encrypted at rest.
    const [stored] = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.guardianLinkId, inv.id));
    expect(Buffer.from(stored!.endpointEnc).includes(Buffer.from(s.endpoint))).toBe(false);
  });
  it('rejects an expired invite and unknown tokens', async () => {
    const inv = await invite(a);
    const db = await getApiDb();
    await db.update(guardianLinks).set({ inviteExpiresAt: new Date(Date.now() - 1000) }).where(eq(guardianLinks.id, inv.id));
    expect((await pub.get(`/api/guardians/invite/${inv.token}`)).body).toEqual({ valid: false, reason: 'expired' });
    const res = await pub.post(`/api/guardians/invite/${inv.token}/accept`, { subscription: sub() });
    expect(res.status).toBe(410);
    expect((await pub.get('/api/guardians/invite/not-a-real-token-0123456789')).body.valid).toBe(false);
  });
  it('refuses push endpoints on unknown hosts', async () => {
    const inv = await invite(a);
    const res = await pub.post(`/api/guardians/invite/${inv.token}/accept`, {
      subscription: { endpoint: 'https://evil.example.com/x', keys: sub().keys },
    });
    expect(res.status).toBe(400);
    expect((await pub.get(`/api/guardians/invite/${inv.token}`)).body.valid).toBe(true);
  });
  it('links the contact name as the label and cascades with the contact', async () => {
    const db = await getApiDb();
    const [c] = await db.insert(trustedContacts).values({ userId: a.id, name: 'Sister', phone: '+4915112345670' }).returning();
    const g = await linked(a, c!.id);
    const list = await a.c.get('/api/guardians');
    const mine = list.body.guardians.find((x: { id: string }) => x.id === g.id);
    expect(mine).toMatchObject({ label: 'Sister', accepted: true, devices: 1, contactId: c!.id });
    await db.delete(trustedContacts).where(eq(trustedContacts.id, c!.id));
    expect(await db.select().from(guardianLinks).where(eq(guardianLinks.id, g.id))).toHaveLength(0);
  });
});

describe('ownership isolation', () => {
  it('user B cannot list or revoke user A guardians', async () => {
    const g = await linked(a);
    const listB = await b.c.get('/api/guardians');
    expect(listB.status).toBe(200);
    expect(listB.body.guardians.some((x: { id: string }) => x.id === g.id)).toBe(false);
    expect((await b.c.del(`/api/guardians/${g.id}`)).status).toBe(404);
    const listA = await a.c.get('/api/guardians');
    expect(listA.body.guardians.some((x: { id: string }) => x.id === g.id)).toBe(true);
    expect((await a.c.del(`/api/guardians/${g.id}`)).status).toBe(200);
    const db = await getApiDb();
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.guardianLinkId, g.id))).toHaveLength(0);
  });
});

describe('unsubscribe', () => {
  it('needs the per-subscription secret and then stops alerts', async () => {
    const g = await linked(a);
    expect((await pub.post('/api/guardians/unsubscribe', { endpoint: g.sub.endpoint, secret: 'wrong-secret-value' })).status).toBe(404);
    const ok = await pub.post('/api/guardians/unsubscribe', { endpoint: g.sub.endpoint, secret: g.secret });
    expect(ok.status).toBe(200);
    const db = await getApiDb();
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.guardianLinkId, g.id))).toHaveLength(0);
    expect((await pub.post('/api/guardians/unsubscribe', { endpoint: g.sub.endpoint, secret: g.secret })).status).toBe(404);
  });
});

describe('push public key and health', () => {
  it('serves the VAPID public key only when configured', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    expect((await request(app).get('/api/push/public-key')).status).toBe(503);
    expect((await request(app).get('/api/health')).body.services).toMatchObject({ notification: 'not_configured', push: 'not_configured' });
    process.env.VAPID_PUBLIC_KEY = 'public-key-value';
    process.env.VAPID_PRIVATE_KEY = 'private-key-value';
    const res = await request(app).get('/api/push/public-key');
    expect(res.body).toEqual({ publicKey: 'public-key-value' });
    const health = await request(app).get('/api/health');
    expect(health.body.services).toMatchObject({ notification: 'configured', push: 'configured', sms: 'not_configured' });
    expect(health.text).not.toContain('private-key-value');
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });
});

describe('POST /api/sos/:id/notify with guardians', () => {
  it('sends to every device of every accepted guardian and records sent_to_provider, never delivered', async () => {
    const u = await signedUp('gd-notify@example.com');
    const g1 = await linked(u);
    const g2 = await linked(u);
    // An unaccepted invite and a revoked guardian get nothing.
    await invite(u);
    const g3 = await linked(u);
    expect((await u.c.del(`/api/guardians/${g3.id}`)).status).toBe(200);
    const fake = new FakePush();
    setPushProvider(fake);
    const id = await event(u, 'real');
    const res = await u.c.post(`/api/sos/${id}/notify`);
    expect(res.status).toBe(200);
    expect(fake.sent.map((s) => s.target.endpoint).sort()).toEqual([g1.sub.endpoint, g2.sub.endpoint].sort());
    expect(res.body.guardianResults).toHaveLength(2);
    const p = fake.sent[0]!.payload;
    expect(p.title).toBe('SOS from Aisha');
    expect(p.body).toBe('I need help. Tap to see my live location.');
    expect(p.data.mapUrl).toBe('https://www.google.com/maps?q=33.6,73');
    expect(p.data.eventId).toBe(id);
    const db = await getApiDb();
    const rows = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.emergencyEventId, id));
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'sent_to_provider' && r.channel === 'push' && r.contactId === null)).toBe(true);
    expect(res.body.event.deliveryStatus).toBe('sent_to_provider');
    // A repeated call does not alert them again.
    const again = await u.c.post(`/api/sos/${id}/notify`);
    expect(again.status).toBe(200);
    expect(fake.sent).toHaveLength(2);
    const detail = await u.c.get(`/api/sos/${id}`);
    expect(detail.body.event.deliveries.filter((d: { channel: string }) => d.channel === 'push')).toHaveLength(2);
  });
  it('marks failures and removes subscriptions the push service reports gone', async () => {
    const u = await signedUp('gd-gone@example.com');
    const ok = await linked(u);
    const gone = await linked(u);
    const bad = await linked(u);
    const fake = new FakePush((t) =>
      t.endpoint === gone.sub.endpoint ? { status: 'gone', httpStatus: 410 } : t.endpoint === bad.sub.endpoint ? { status: 'failed', httpStatus: 500 } : { status: 'accepted', httpStatus: 201 },
    );
    setPushProvider(fake);
    const id = await event(u, 'real');
    const res = await u.c.post(`/api/sos/${id}/notify`);
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.guardianResults.map((r: { guardianLinkId: string; status: string }) => [r.guardianLinkId, r.status]));
    expect(byId[ok.id]).toBe('sent_to_provider');
    expect(byId[gone.id]).toBe('failed');
    expect(byId[bad.id]).toBe('failed');
    const db = await getApiDb();
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.guardianLinkId, gone.id))).toHaveLength(0);
    const [still] = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.guardianLinkId, bad.id));
    expect(still!.failureCount).toBe(1);
  });
  it('never sends in Test Mode', async () => {
    const u = await signedUp('gd-test@example.com');
    await linked(u);
    const fake = new FakePush();
    setPushProvider(fake);
    const id = await event(u, 'test');
    const res = await u.c.post(`/api/sos/${id}/notify`);
    expect(res.status).toBe(409);
    expect(fake.sent).toHaveLength(0);
  });
  it('answers 503 when neither SMS nor push is configured', async () => {
    const u = await signedUp('gd-none@example.com');
    const id = await event(u, 'real');
    expect((await u.c.post(`/api/sos/${id}/notify`)).status).toBe(503);
  });
  it('answers 422 when push is configured but there are no guardians', async () => {
    const u = await signedUp('gd-empty@example.com');
    setPushProvider(new FakePush());
    const id = await event(u, 'real');
    expect((await u.c.post(`/api/sos/${id}/notify`)).status).toBe(422);
  });
});

describe('POST /api/admin/migrate', () => {
  it('is 404 without MIGRATION_SECRET and 401 with a wrong bearer', async () => {
    delete process.env.MIGRATION_SECRET;
    expect((await request(app).post('/api/admin/migrate')).status).toBe(404);
    process.env.MIGRATION_SECRET = 'm'.repeat(40);
    expect((await request(app).post('/api/admin/migrate').set('Authorization', 'Bearer nope')).status).toBe(401);
    delete process.env.MIGRATION_SECRET;
  });
});

describe('account deletion', () => {
  it('cascades guardian links, devices and push deliveries with the user', async () => {
    const u = await signedUp('gd-delete@example.com');
    const db = await getApiDb();
    const [c] = await db.insert(trustedContacts).values({ userId: u.id, name: 'Mum', phone: '+4915112345671' }).returning();
    const g = await linked(u, c!.id);
    setPushProvider(new FakePush());
    const id = await event(u, 'real');
    expect((await u.c.post(`/api/sos/${id}/notify`)).status).toBe(200);
    const res = await u.c.post('/api/users/delete', { password: PASSWORD });
    expect(res.status).toBe(200);
    expect(await db.select().from(guardianLinks).where(eq(guardianLinks.id, g.id))).toHaveLength(0);
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.guardianLinkId, g.id))).toHaveLength(0);
  });
});
