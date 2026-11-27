// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { emergencyEvents, incidents, notificationDeliveries, trustedContacts, users } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { createApp } from './index.ts';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const KEY = Buffer.alloc(32, 9).toString('base64');
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

type Method = 'post' | 'patch' | 'delete';

async function client() {
  const ip = nextIp();
  const jar = new Map<string, string>();
  const absorb = (res: request.Response) => {
    const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
    for (const c of Array.isArray(sc) ? sc : sc ? [sc] : []) {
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
  const send = async (method: Method, path: string, body?: unknown) =>
    absorb(
      await request(app)
        [method](path)
        // The sos preset allows 10 requests/min per IP; use a fresh IP per SOS create so tests don't trip it.
        .set('X-Forwarded-For', method === 'post' && path === '/api/sos' ? nextIp() : ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  const get = async (path: string) => absorb(await request(app).get(path).set('X-Forwarded-For', ip).set('Cookie', cookie()));
  return {
    post: (p: string, b?: unknown) => send('post', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    del: (p: string) => send('delete', p),
    get,
    ip,
    cookie,
  };
}
type Client = Awaited<ReturnType<typeof client>>;

async function signedUp(email: string) {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  const db = await getApiDb();
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id };
}

async function addContact(userId: string, name: string): Promise<string> {
  const db = await getApiDb();
  const [row] = await db.insert(trustedContacts).values({ userId, name, phone: '+4915112345678' }).returning();
  return row!.id;
}

let a: { c: Client; id: string };
let b: { c: Client; id: string };

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = KEY;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
  a = await signedUp('sd-a@example.com');
  b = await signedUp('sd-b@example.com');
}, 90000);

afterAll(() => {
  process.env = originalEnv;
});

describe('auth and CSRF', () => {
  it.each(['/api/sos', '/api/journeys', '/api/incidents'])('%s requires a session (401)', async (path) => {
    expect((await request(app).get(path)).status).toBe(401);
  });

  it('rejects writes without a CSRF token (403)', async () => {
    const res = await request(app)
      .post('/api/incidents')
      .set('Origin', ORIGIN)
      .set('Cookie', a.c.cookie())
      .send({ category: 'other', occurredAt: '2025-01-01T10:00:00Z', description: 'x' });
    expect(res.status).toBe(403);
  });
});

describe('SOS events', () => {
  it('creates, lists and reads a live event; coordinates stored only with consent', async () => {
    const created = await a.c.post('/api/sos', {
      mode: 'real',
      locationConsent: true,
      lat: 52.5,
      lng: 13.4,
      message: 'Help, I am at the station',
    });
    expect(created.status).toBe(201);
    expect(created.body.event.deliveryStatus).toBe('not_attempted');
    expect(created.body.event.lat).toBe(52.5);
    expect(created.body.event.message).toBe('Help, I am at the station');
    const id = created.body.event.id as string;

    const db = await getApiDb();
    const [raw] = await db.select().from(emergencyEvents).where(eq(emergencyEvents.id, id));
    expect(Buffer.from(raw!.messageEnc!).toString('utf8')).not.toContain('station');

    const list = await a.c.get('/api/sos');
    expect(list.body.events.map((e: { id: string }) => e.id)).toContain(id);
    const detail = await a.c.get(`/api/sos/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.event.deliveries).toEqual([]);
  });

  it('rejects coordinates without location consent and stores none', async () => {
    const res = await a.c.post('/api/sos', { mode: 'real', locationConsent: false, lat: 1, lng: 2 });
    expect(res.status).toBe(400);
    expect(res.body.fields.lat).toBe('location_consent_required');
    const ok = await a.c.post('/api/sos', { mode: 'real', locationConsent: false });
    expect(ok.status).toBe(201);
    expect(ok.body.event.lat).toBeNull();
    expect(ok.body.event.lng).toBeNull();
  });

  it('test-mode events never have deliveries and cannot be marked prepared', async () => {
    const created = await a.c.post('/api/sos', { mode: 'test', locationConsent: false, message: 'drill' });
    expect(created.status).toBe(201);
    expect(created.body.event.deliveryStatus).toBe('not_attempted');
    const id = created.body.event.id as string;
    expect((await a.c.post('/api/sos', { mode: 'test', locationConsent: false, deliveryStatus: 'prepared' })).status).toBe(400);
    expect((await a.c.patch(`/api/sos/${id}`, { deliveryStatus: 'prepared' })).status).toBe(400);
    const db = await getApiDb();
    const rows = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.emergencyEventId, id));
    expect(rows).toHaveLength(0);
    expect((await a.c.get(`/api/sos/${id}`)).body.event.deliveries).toEqual([]);
  });

  it.each(['delivered', 'sent', 'sent_to_provider', 'failed', 'unknown'])(
    'cannot forge deliveryStatus=%s on create or update',
    async (status) => {
      expect((await a.c.post('/api/sos', { mode: 'real', locationConsent: false, deliveryStatus: status })).status).toBe(400);
      const ev = await a.c.post('/api/sos', { mode: 'real', locationConsent: false });
      const res = await a.c.patch(`/api/sos/${ev.body.event.id}`, { deliveryStatus: status });
      expect(res.status).toBe(400);
      expect((await a.c.get(`/api/sos/${ev.body.event.id}`)).body.event.deliveryStatus).toBe('not_attempted');
    },
  );

  it('the database refuses a delivery state on a test event', async () => {
    const db = await getApiDb();
    await expect(
      db.insert(emergencyEvents).values({ userId: a.id, mode: 'test', deliveryStatus: 'delivered' }),
    ).rejects.toThrow();
  });

  it('lets the user cancel and mark prepared; rejects unknown fields', async () => {
    const ev = await a.c.post('/api/sos', { mode: 'real', locationConsent: false });
    const id = ev.body.event.id as string;
    const prepared = await a.c.patch(`/api/sos/${id}`, { deliveryStatus: 'prepared' });
    expect(prepared.body.event.deliveryStatus).toBe('prepared');
    const cancelled = await a.c.patch(`/api/sos/${id}`, { status: 'cancelled' });
    expect(cancelled.body.event.status).toBe('cancelled');
    expect((await a.c.patch(`/api/sos/${id}`, { mode: 'test' })).status).toBe(400);
    expect((await a.c.patch(`/api/sos/${id}`, {})).status).toBe(400);
  });

  it('shows provider-written deliveries on the detail view', async () => {
    const ev = await a.c.post('/api/sos', { mode: 'real', locationConsent: false });
    const id = ev.body.event.id as string;
    const contactId = await addContact(a.id, 'Mum');
    const db = await getApiDb();
    await db.insert(notificationDeliveries).values({ emergencyEventId: id, contactId, providerMessageId: 'SM1', status: 'queued' });
    const detail = await a.c.get(`/api/sos/${id}`);
    expect(detail.body.event.deliveries).toEqual([expect.objectContaining({ contactId, status: 'queued' })]);
  });

  it('rejects contacts owned by someone else and invalid input', async () => {
    const foreign = await addContact(b.id, 'Theirs');
    const res = await a.c.post('/api/sos', { mode: 'real', locationConsent: false, contactIds: [foreign] });
    expect(res.status).toBe(400);
    expect(res.body.fields.contactIds).toBe('unknown_contact');
    expect((await a.c.post('/api/sos', { mode: 'live', locationConsent: false })).status).toBe(400);
    expect((await a.c.post('/api/sos', { mode: 'real' })).status).toBe(400);
  });

  it('isolates events between users (404)', async () => {
    const ev = await a.c.post('/api/sos', { mode: 'real', locationConsent: false });
    const id = ev.body.event.id as string;
    expect((await b.c.get(`/api/sos/${id}`)).status).toBe(404);
    expect((await b.c.patch(`/api/sos/${id}`, { status: 'cancelled' })).status).toBe(404);
    expect((await b.c.get('/api/sos')).body.events.map((e: { id: string }) => e.id)).not.toContain(id);
    expect((await a.c.get('/api/sos/not-a-uuid')).status).toBe(404);
  });
});

describe('journeys', () => {
  const base = { startText: 'Home', destinationText: 'Work', eta: new Date(Date.now() + 3 * 3600_000).toISOString() };

  it('supports CRUD with own contacts, consent and deadline', async () => {
    const contactId = await addContact(a.id, 'Sis');
    const deadline = new Date(Date.now() + 4 * 3600_000).toISOString();
    const created = await a.c.post('/api/journeys', {
      ...base,
      contactIds: [contactId],
      shareConsent: true,
      missedCheckinDeadline: deadline,
      checkInIntervalMinutes: 60,
    });
    expect(created.status).toBe(201);
    const j = created.body.journey;
    expect(j.status).toBe('planned');
    expect(j.shareConsent).toBe(true);
    expect(j.contactIds).toEqual([contactId]);
    expect(j.missedCheckinDeadline).toBe(new Date(deadline).toISOString());
    expect(j.checkIns).toEqual([]);

    expect((await a.c.get('/api/journeys')).body.journeys.map((x: { id: string }) => x.id)).toContain(j.id);
    const patched = await a.c.patch(`/api/journeys/${j.id}`, { shareConsent: false, contactIds: [] });
    expect(patched.body.journey.shareConsent).toBe(false);
    expect(patched.body.journey.contactIds).toEqual([]);

    expect((await a.c.del(`/api/journeys/${j.id}`)).status).toBe(204);
    expect((await a.c.get(`/api/journeys/${j.id}`)).status).toBe(404);
  });

  it('enforces status transitions and schedules check-ins on start', async () => {
    const j = (await a.c.post('/api/journeys', { ...base, checkInIntervalMinutes: 60 })).body.journey;
    expect((await a.c.patch(`/api/journeys/${j.id}`, { status: 'completed' })).status).toBe(409);
    const started = await a.c.patch(`/api/journeys/${j.id}`, { status: 'active' });
    expect(started.body.journey.status).toBe('active');
    expect(started.body.journey.checkIns.length).toBe(2);
    const cancelled = await a.c.patch(`/api/journeys/${j.id}`, { status: 'cancelled' });
    expect(cancelled.body.journey.checkIns).toEqual([]);
    expect((await a.c.patch(`/api/journeys/${j.id}`, { status: 'active' })).status).toBe(409);
    expect((await a.c.patch(`/api/journeys/${j.id}`, { eta: base.eta })).status).toBe(409);
  });

  it('records check-ins and safe arrival', async () => {
    const j = (await a.c.post('/api/journeys', { ...base, status: 'active', checkInIntervalMinutes: 60 })).body.journey;
    const first = j.checkIns[0];
    const ci = await a.c.post(`/api/journeys/${j.id}/checkins`, {});
    expect(ci.status).toBe(201);
    expect(ci.body.checkIn.id).toBe(first.id);
    expect(ci.body.checkIn.status).toBe('confirmed');
    expect((await a.c.post(`/api/journeys/${j.id}/checkins`, { checkinId: first.id })).status).toBe(409);
    expect((await a.c.get(`/api/journeys/${j.id}/checkins`)).body.checkIns.length).toBe(2);

    const arrived = await a.c.post(`/api/journeys/${j.id}/arrive`);
    expect(arrived.status).toBe(200);
    expect(arrived.body.journey.status).toBe('completed');
    expect(arrived.body.journey.arrivedAt).not.toBeNull();
    expect(arrived.body.journey.checkIns.every((c: { status: string }) => c.status === 'confirmed')).toBe(true);
    expect((await a.c.post(`/api/journeys/${j.id}/arrive`)).status).toBe(409);
    expect((await a.c.post(`/api/journeys/${j.id}/checkins`, {})).status).toBe(409);
  });

  it('validates input and restricts contacts to the user', async () => {
    const foreign = await addContact(b.id, 'Theirs');
    const res = await a.c.post('/api/journeys', { ...base, contactIds: [foreign] });
    expect(res.status).toBe(400);
    expect(res.body.fields.contactIds).toBe('unknown_contact');
    expect((await a.c.post('/api/journeys', { ...base, eta: 'tomorrow' })).status).toBe(400);
    expect((await a.c.post('/api/journeys', { ...base, bogus: 1 })).status).toBe(400);
  });

  it('isolates journeys and check-ins between users (404)', async () => {
    const j = (await a.c.post('/api/journeys', { ...base, status: 'active' })).body.journey;
    expect((await b.c.get(`/api/journeys/${j.id}`)).status).toBe(404);
    expect((await b.c.patch(`/api/journeys/${j.id}`, { status: 'cancelled' })).status).toBe(404);
    expect((await b.c.post(`/api/journeys/${j.id}/checkins`, {})).status).toBe(404);
    expect((await b.c.get(`/api/journeys/${j.id}/checkins`)).status).toBe(404);
    expect((await b.c.post(`/api/journeys/${j.id}/arrive`)).status).toBe(404);
    expect((await b.c.del(`/api/journeys/${j.id}`)).status).toBe(404);
    expect((await b.c.get('/api/journeys')).body.journeys.map((x: { id: string }) => x.id)).not.toContain(j.id);
    expect((await a.c.get(`/api/journeys/${j.id}`)).status).toBe(200);
  });
});

describe('incidents', () => {
  const body = { category: 'harassment', occurredAt: '2025-03-01T18:30:00Z', description: 'Followed home', notes: 'Plate ABC' };

  it('supports CRUD and encrypts description and notes at rest', async () => {
    const created = await a.c.post('/api/incidents', body);
    expect(created.status).toBe(201);
    const id = created.body.incident.id as string;
    expect(created.body.incident.description).toBe('Followed home');

    const db = await getApiDb();
    const [raw] = await db.select().from(incidents).where(eq(incidents.id, id));
    expect(Buffer.from(raw!.descriptionEnc).toString('utf8')).not.toContain('Followed');
    expect(Buffer.from(raw!.notesEnc!).toString('utf8')).not.toContain('Plate');

    expect((await a.c.get('/api/incidents')).body.incidents.map((x: { id: string }) => x.id)).toContain(id);
    const patched = await a.c.patch(`/api/incidents/${id}`, { description: 'Updated', notes: '' });
    expect(patched.body.incident.description).toBe('Updated');
    expect(patched.body.incident.notes).toBeNull();
    expect((await a.c.get(`/api/incidents/${id}`)).body.incident.category).toBe('harassment');
    expect((await a.c.del(`/api/incidents/${id}`)).status).toBe(204);
    expect((await a.c.get(`/api/incidents/${id}`)).status).toBe(404);
  });

  it('validates input', async () => {
    expect((await a.c.post('/api/incidents', { ...body, category: 'nope' })).status).toBe(400);
    expect((await a.c.post('/api/incidents', { ...body, occurredAt: 'yesterday' })).status).toBe(400);
    expect((await a.c.post('/api/incidents', { ...body, description: '' })).status).toBe(400);
    const id = (await a.c.post('/api/incidents', body)).body.incident.id;
    expect((await a.c.patch(`/api/incidents/${id}`, {})).status).toBe(400);
  });

  it('isolates incidents between users (404)', async () => {
    const id = (await a.c.post('/api/incidents', body)).body.incident.id as string;
    expect((await b.c.get(`/api/incidents/${id}`)).status).toBe(404);
    expect((await b.c.patch(`/api/incidents/${id}`, { description: 'x' })).status).toBe(404);
    expect((await b.c.del(`/api/incidents/${id}`)).status).toBe(404);
    expect((await b.c.get('/api/incidents')).body.incidents.map((x: { id: string }) => x.id)).not.toContain(id);
    expect((await a.c.get(`/api/incidents/${id}`)).status).toBe(200);
  });
});
