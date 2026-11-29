// @vitest-environment node
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { emergencyEvents, notificationDeliveries, trustedContacts, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { TwilioProvider } from '../api/_lib/providers/notification.js';
import { createApp } from './index.js';

const PATH = '/api/notifications/webhooks/twilio';
const TOKEN = '12345';
const URL_ = 'https://mycompany.com/myapp.php?foo=1&bar=2';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let n = 0;

/** Independent re-implementation of Twilio's documented algorithm (not the code under test). */
function sign(url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url);
  return createHmac('sha1', TOKEN).update(Buffer.from(data, 'utf-8')).digest('base64');
}
const WEBHOOK_URL = 'https://sheguard.example.com' + PATH;
async function post(params: Record<string, string>, signature: string | null = sign(WEBHOOK_URL, params)) {
  const r = request(app).post(PATH).type('form');
  if (signature !== null) r.set('X-Twilio-Signature', signature);
  return r.send(params);
}
async function seed(statuses: string[]): Promise<{ eventId: string; sids: string[] }> {
  const db = await getApiDb();
  const email = `wh${n++}@example.com`;
  const [u] = await db.insert(users).values({ email, passwordHash: 'x' }).returning();
  const [ev] = await db
    .insert(emergencyEvents)
    .values({ userId: u!.id, mode: 'real', locationConsent: false, contactIds: [], deliveryStatus: 'sent_to_provider' })
    .returning();
  const sids: string[] = [];
  for (const status of statuses) {
    const [c] = await db.insert(trustedContacts).values({ userId: u!.id, name: 'C', phone: '+4915100000000', verificationState: 'verified' }).returning();
    const sid = `SM${n}${sids.length}${Math.random().toString(16).slice(2, 10)}`;
    sids.push(sid);
    await db.insert(notificationDeliveries).values({ emergencyEventId: ev!.id, contactId: c!.id, providerMessageId: sid, status });
  }
  return { eventId: ev!.id, sids };
}
const rowStatus = async (sid: string) => {
  const db = await getApiDb();
  return (await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.providerMessageId, sid)))[0]!.status;
};
const eventStatus = async (id: string) => {
  const db = await getApiDb();
  return (await db.select().from(emergencyEvents).where(eq(emergencyEvents.id, id)))[0]!.deliveryStatus;
};

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
  process.env.TWILIO_AUTH_TOKEN = TOKEN;
  process.env.SITE_URL = 'https://sheguard.example.com/';
  delete process.env.TWILIO_WEBHOOK_URL;
  await getApiDb();
  app = createApp({ allowedOrigins: [] });
}, 90000);
afterAll(() => {
  process.env = originalEnv;
});

describe('Twilio signature algorithm', () => {
  it('matches an independently computed signature (Twilio algorithm)', async () => {
    const { computeTwilioSignature } = await import('../api/_lib/notifications/twilioWebhook.js');
    const params = { CallSid: 'CA1234567890ABCDE', Caller: '+12349013030', Digits: '1234', From: '+12349013030', To: '+18005551212' };
    const expected = sign(URL_, params);
    expect(computeTwilioSignature(TOKEN, URL_, params)).toBe(expected);
  });
});

describe('POST /api/notifications/webhooks/twilio', () => {
  it('applies a validly signed delivered callback and recomputes the aggregate', async () => {
    const { eventId, sids } = await seed(['sent_to_provider', 'sent_to_provider']);
    const res = await post({ MessageSid: sids[0]!, MessageStatus: 'delivered', To: '+4915100000000' });
    expect(res.status).toBe(200);
    expect(await rowStatus(sids[0]!)).toBe('delivered');
    expect(await rowStatus(sids[1]!)).toBe('sent_to_provider');
    expect(await eventStatus(eventId)).toBe('delivered');
  });
  it('rejects invalid or missing signatures with 403 and changes nothing', async () => {
    const { eventId, sids } = await seed(['sent_to_provider']);
    const params = { MessageSid: sids[0]!, MessageStatus: 'delivered' };
    expect((await post(params, 'bogus')).status).toBe(403);
    expect((await post(params, null)).status).toBe(403);
    expect((await post(params, sign('https://evil.example.com' + PATH, params))).status).toBe(403);
    expect(await rowStatus(sids[0]!)).toBe('sent_to_provider');
    expect(await eventStatus(eventId)).toBe('sent_to_provider');
  });
  it('does not regress final statuses on out-of-order callbacks', async () => {
    const { eventId, sids } = await seed(['sent_to_provider']);
    await post({ MessageSid: sids[0]!, MessageStatus: 'delivered' });
    for (const s of ['sent', 'queued', 'failed', 'undelivered']) await post({ MessageSid: sids[0]!, MessageStatus: s });
    expect(await rowStatus(sids[0]!)).toBe('delivered');
    expect(await eventStatus(eventId)).toBe('delivered');
    const f = await seed(['sent_to_provider']);
    await post({ MessageSid: f.sids[0]!, MessageStatus: 'undelivered' });
    await post({ MessageSid: f.sids[0]!, MessageStatus: 'delivered' });
    expect(await rowStatus(f.sids[0]!)).toBe('failed');
    expect(await eventStatus(f.eventId)).toBe('failed');
  });
  it('ignores unknown sids, placeholder ids and unmapped statuses', async () => {
    const { eventId, sids } = await seed(['sent_to_provider']);
    expect((await post({ MessageSid: 'SMnope', MessageStatus: 'delivered' })).status).toBe(200);
    expect((await post({ MessageSid: 'unknown:abc', MessageStatus: 'delivered' })).status).toBe(200);
    expect((await post({ MessageSid: sids[0]!, MessageStatus: 'read' })).status).toBe(200);
    expect(await rowStatus(sids[0]!)).toBe('sent_to_provider');
    expect(await eventStatus(eventId)).toBe('sent_to_provider');
  });
  it('aggregates honestly across contacts and is idempotent', async () => {
    const { eventId, sids } = await seed(['sent_to_provider', 'sent_to_provider']);
    await post({ MessageSid: sids[0]!, MessageStatus: 'failed' });
    expect(await eventStatus(eventId)).toBe('sent_to_provider');
    await post({ MessageSid: sids[1]!, MessageStatus: 'undelivered' });
    expect(await eventStatus(eventId)).toBe('failed');
    const again = await post({ MessageSid: sids[1]!, MessageStatus: 'undelivered' });
    expect(again.status).toBe(200);
    expect(await eventStatus(eventId)).toBe('failed');
    const db = await getApiDb();
    expect(await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.emergencyEventId, eventId))).toHaveLength(2);
  });
});

describe('TwilioProvider StatusCallback', () => {
  it('sends StatusCallback only when configured', async () => {
    const bodies: string[] = [];
    const fetchImpl = (async (_u: string, init: { body: string }) => {
      bodies.push(init.body);
      return new Response(JSON.stringify({ sid: 'SM1' }), { status: 201 });
    }) as unknown as typeof fetch;
    const base = { accountSid: 'AC', authToken: 't', from: '+1', fetchImpl };
    await new TwilioProvider({ ...base, statusCallback: WEBHOOK_URL }).send({ to: '+2', body: 'b' });
    await new TwilioProvider(base).send({ to: '+2', body: 'b' });
    expect(new URLSearchParams(bodies[0]).get('StatusCallback')).toBe(WEBHOOK_URL);
    expect(new URLSearchParams(bodies[1]).has('StatusCallback')).toBe(false);
  });
});
