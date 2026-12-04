// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { emergencyEvents, notificationDeliveries, trustedContacts, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import {
  NullNotificationProvider,
  TwilioProvider,
  setNotificationProvider,
  type NotificationMessage,
  type NotificationProvider,
} from '../api/_lib/providers/notification.js';
import { createApp } from './index.js';
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
const SECRET_BODY = 'EMERGENCY secret-body-xyz';
const PHONE = '+4915112345678';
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
  const post = async (path: string, body?: unknown) =>
    absorb(
      await request(app)
        .post(path)
        .set('X-Forwarded-For', nextIp())
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  const get = async (path: string) => absorb(await request(app).get(path).set('X-Forwarded-For', nextIp()).set('Cookie', cookie()));
  return { post, get };
}
async function signedUp(email: string) {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  const db = await getApiDb();
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id };
}
async function addContact(userId: string, over: Partial<typeof trustedContacts.$inferInsert> = {}): Promise<string> {
  const db = await getApiDb();
  const [row] = await db
    .insert(trustedContacts)
    .values({ userId, name: 'Contact', phone: PHONE, verificationState: 'verified', ...over })
    .returning();
  return row!.id;
}
class FakeProvider implements NotificationProvider {
  readonly configured = true;
  sent: NotificationMessage[] = [];
  constructor(private readonly outcome: 'accepted' | 'failed' = 'accepted') {}
  async send(m: NotificationMessage) {
    this.sent.push(m);
    return this.outcome === 'accepted' ? { status: 'accepted' as const, providerMessageId: `SM${this.sent.length}x${Math.random()}` } : { status: 'failed' as const };
  }
}
let a: Awaited<ReturnType<typeof signedUp>>;
let b: Awaited<ReturnType<typeof signedUp>>;
beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
  a = await signedUp('sn-a@example.com');
  b = await signedUp('sn-b@example.com');
}, 90000);
afterEach(() => setNotificationProvider(undefined));
afterAll(() => {
  process.env = originalEnv;
});
async function event(who: typeof a, mode: 'real' | 'test', contactIds: string[]): Promise<string> {
  const res = await who.c.post('/api/sos', { mode, locationConsent: false, message: SECRET_BODY, contactIds });
  expect(res.status).toBe(201);
  return res.body.event.id;
}
describe('POST /api/sos/:id/notify', () => {
  it('requires a session and CSRF', async () => {
    const anon = await client();
    expect((await anon.post('/api/sos/00000000-0000-4000-8000-000000000000/notify')).status).toBe(401);
    const res = await request(app).post('/api/sos/00000000-0000-4000-8000-000000000000/notify').set('Origin', ORIGIN);
    expect([401, 403]).toContain(res.status);
  });
  it('rejects test-mode events with 409 and sends nothing', async () => {
    const p = new FakeProvider();
    setNotificationProvider(p);
    const cid = await addContact(a.id);
    const id = await event(a, 'test', [cid]);
    const res = await a.c.post(`/api/sos/${id}/notify`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('test_mode_never_sends');
    expect(p.sent).toHaveLength(0);
  });
  it('answers 503 notification_not_configured with the null provider', async () => {
    setNotificationProvider(new NullNotificationProvider());
    const id = await event(a, 'real', [await addContact(a.id)]);
    const res = await a.c.post(`/api/sos/${id}/notify`);
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('notification_not_configured');
    expect((await a.c.get(`/api/sos/${id}`)).body.event.deliveryStatus).toBe('not_attempted');
  });
  it('sends only to verified, consented contacts and never reports delivered', async () => {
    const p = new FakeProvider();
    setNotificationProvider(p);
    const ok = await addContact(a.id, { name: 'ok' });
    const unverified = await addContact(a.id, { name: 'u', verificationState: 'unverified' });
    const noConsent = await addContact(a.id, { name: 'n', notifySos: false });
    const id = await event(a, 'real', [ok, unverified, noConsent]);
    const res = await a.c.post(`/api/sos/${id}/notify`);
    expect(res.status).toBe(200);
    expect(p.sent).toHaveLength(1);
    expect(p.sent[0]!.to).toBe(PHONE);
    // The SMS carries the message plus the contact's live-location link.
    expect(p.sent[0]!.body).toMatch(new RegExp(`^${SECRET_BODY}\\nLive: http://localhost:5173/alert/[A-Za-z0-9_-]{20,}$`));
    expect(res.body.results).toEqual([{ contactId: ok, status: 'sent_to_provider' }]);
    expect(res.body.skipped).toEqual(
      expect.arrayContaining([
        { contactId: unverified, reason: 'unverified' },
        { contactId: noConsent, reason: 'no_consent' },
      ]),
    );
    expect(res.body.event.deliveryStatus).toBe('sent_to_provider');
    const db = await getApiDb();
    const rows = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.emergencyEventId, id));
    expect(rows).toHaveLength(1);
    expect(rows.every((r) => r.status !== 'delivered')).toBe(true);
    // Repeat: nothing is resent.
    const again = await a.c.post(`/api/sos/${id}/notify`);
    expect(again.status).toBe(422);
    expect(p.sent).toHaveLength(1);
  });
  it('records failed honestly when the provider rejects', async () => {
    setNotificationProvider(new FakeProvider('failed'));
    const cid = await addContact(a.id);
    const id = await event(a, 'real', [cid]);
    const res = await a.c.post(`/api/sos/${id}/notify`);
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([{ contactId: cid, status: 'failed' }]);
    expect(res.body.event.deliveryStatus).toBe('failed');
    const db = await getApiDb();
    const [ev] = await db.select().from(emergencyEvents).where(eq(emergencyEvents.id, id));
    expect(ev!.deliveryStatus).toBe('failed');
  });
  it("does not let another user notify on someone else's event", async () => {
    const p = new FakeProvider();
    setNotificationProvider(p);
    const id = await event(a, 'real', [await addContact(a.id)]);
    expect((await b.c.post(`/api/sos/${id}/notify`)).status).toBe(404);
    expect(p.sent).toHaveLength(0);
  });
});
describe('TwilioProvider', () => {
  it('posts to Twilio and logs no secrets', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ sid: 'SM123' }), { status: 201 }));
    const tw = new TwilioProvider({ accountSid: 'ACxyz', authToken: 'tok-secret', from: '+100', fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(await tw.send({ to: PHONE, body: SECRET_BODY })).toEqual({ status: 'accepted', providerMessageId: 'SM123' });
    const bad = new TwilioProvider({ accountSid: 'ACxyz', authToken: 'tok-secret', from: '+100', fetchImpl: (async () => { throw new Error(`boom ${SECRET_BODY}`); }) as unknown as typeof fetch });
    expect(await bad.send({ to: PHONE, body: SECRET_BODY })).toEqual({ status: 'failed' });
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    for (const secret of ['tok-secret', SECRET_BODY, PHONE]) expect(logged).not.toContain(secret);
    spies.forEach((s) => s.mockRestore());
  });
});
