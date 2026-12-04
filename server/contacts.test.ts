// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { contactVerificationCodes, trustedContacts, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { setVerificationSender } from '../api/_lib/contacts/sender.js';
import { RESEND_COOLDOWN_MS, MAX_CODE_ATTEMPTS } from '../api/_lib/contacts/handlers.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

type Method = 'post' | 'put' | 'patch' | 'delete';

function cookiesOf(res: request.Response): string[] {
  const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  return Array.isArray(sc) ? sc : sc ? [sc] : [];
}

async function client() {
  const ip = nextIp();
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
  const send = async (method: Method, path: string, body?: unknown) =>
    absorb(
      await request(app)
        [method](path)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  const get = async (path: string) =>
    absorb(await request(app).get(path).set('X-Forwarded-For', ip).set('Cookie', cookie()));
  return {
    get,
    post: (p: string, b?: unknown) => send('post', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    del: (p: string) => send('delete', p),
    cookie,
    ip,
  };
}

async function signedUp(email: string) {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  const db = await getApiDb();
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id };
}

async function addContact(c: Awaited<ReturnType<typeof client>>, name: string, extra: object = {}) {
  const res = await c.post('/api/contacts', { name, phone: '+15551230000', ...extra });
  expect(res.status).toBe(201);
  return res.body.contact as { id: string; isPrimary: boolean; verificationState: string };
}

const primaries = async (c: Awaited<ReturnType<typeof client>>) =>
  ((await c.get('/api/contacts')).body.contacts as { isPrimary: boolean }[]).filter((x) => x.isPrimary).length;

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);

afterEach(() => {
  setVerificationSender('sms', undefined);
  setVerificationSender('email', undefined);
});

afterAll(() => {
  process.env = originalEnv;
});

describe('contacts CRUD and validation', () => {
  it('requires a session (401) and CSRF on writes (403)', async () => {
    expect((await request(app).get('/api/contacts')).status).toBe(401);
    const a = await signedUp('csrf-c@example.com');
    const res = await request(app)
      .post('/api/contacts')
      .set('Origin', ORIGIN)
      .set('Cookie', a.c.cookie())
      .send({ name: 'X', phone: '+15551230000' });
    expect(res.status).toBe(403);
    expect((await a.c.get('/api/contacts')).body.contacts).toHaveLength(0);
  });

  it('creates, lists, reads, updates and deletes a contact', async () => {
    const a = await signedUp('crud@example.com');
    const created = await a.c.post('/api/contacts', { name: ' Amina ', phone: '+1 555-123-0000', email: 'Amina@Example.com' });
    expect(created.status).toBe(201);
    const c = created.body.contact;
    expect(c).toMatchObject({
      name: 'Amina',
      phone: '+15551230000',
      email: 'amina@example.com',
      isPrimary: true,
      notifySos: true,
      verificationState: 'unverified',
    });
    expect((await a.c.get('/api/contacts')).body.contacts).toHaveLength(1);
    expect((await a.c.get(`/api/contacts/${c.id}`)).body.contact.id).toBe(c.id);

    const patched = await a.c.patch(`/api/contacts/${c.id}`, { name: 'Amina K', notifyJourney: false });
    expect(patched.status).toBe(200);
    expect(patched.body.contact).toMatchObject({ name: 'Amina K', notifyJourney: false, notifySos: true });

    expect((await a.c.del(`/api/contacts/${c.id}`)).status).toBe(200);
    expect((await a.c.get(`/api/contacts/${c.id}`)).status).toBe(404);
  });

  it('accepts every Pakistani phone format and Urdu digits and stores +92XXXXXXXXXX', async () => {
    const a = await signedUp('phones@example.com');
    const formats = ['03001234567', '0300-1234567', '0300 1234567', '+923001234567', '+92 300 1234567', '۰۳۰۰۱۲۳۴۵۶۷'];
    for (const [i, phone] of formats.entries()) {
      const res = await a.c.post('/api/contacts', { name: `Friend ${i}`, phone });
      expect(res.status).toBe(201);
      expect(res.body.contact.phone).toBe('+923001234567');
      if (i === 4) break; // the free plan holds five contacts
    }
    const patched = await a.c.patch(`/api/contacts/${(await a.c.get('/api/contacts')).body.contacts[0].id}`, { phone: '٠٣٢١١٢٣٤٥٦٧' });
    expect(patched.body.contact.phone).toBe('+923211234567');
  });
  it('returns field-specific validation errors', async () => {
    const a = await signedUp('valid@example.com');
    const bad = await a.c.post('/api/contacts', { name: '  ', phone: '12345' });
    expect(bad.status).toBe(400);
    expect(bad.body.fields).toEqual({ name: 'required', phone: 'invalid_phone' });
    expect((await a.c.post('/api/contacts', { name: 'A', phone: '+15551230000', role: 'admin' })).status).toBe(400);
    const c = await addContact(a.c, 'Ok');
    expect((await a.c.patch(`/api/contacts/${c.id}`, {})).status).toBe(400);
    expect((await a.c.patch(`/api/contacts/${c.id}`, { phone: 'abc' })).body.fields.phone).toBe('invalid_phone');
    expect((await a.c.get('/api/contacts/not-a-uuid')).status).toBe(404);
  });
});

describe('primary contact invariant', () => {
  it('keeps exactly one primary across create, set-primary, patch and delete', async () => {
    const a = await signedUp('primary@example.com');
    const c1 = await addContact(a.c, 'One');
    expect(c1.isPrimary).toBe(true);
    const c2 = await addContact(a.c, 'Two');
    expect(c2.isPrimary).toBe(false);
    expect(await primaries(a.c)).toBe(1);

    const c3 = await addContact(a.c, 'Three', { isPrimary: true });
    expect(c3.isPrimary).toBe(true);
    expect(await primaries(a.c)).toBe(1);

    const set = await a.c.post(`/api/contacts/${c1.id}/primary`);
    expect(set.status).toBe(200);
    expect(set.body.contact.isPrimary).toBe(true);
    expect(await primaries(a.c)).toBe(1);

    expect((await a.c.patch(`/api/contacts/${c2.id}`, { isPrimary: true })).status).toBe(200);
    expect(await primaries(a.c)).toBe(1);
    // Cannot un-primary the only primary.
    expect((await a.c.patch(`/api/contacts/${c2.id}`, { isPrimary: false })).status).toBe(409);

    // Deleting the primary promotes another contact.
    expect((await a.c.del(`/api/contacts/${c2.id}`)).status).toBe(200);
    expect(await primaries(a.c)).toBe(1);
    expect((await a.c.get('/api/contacts')).body.contacts).toHaveLength(2);
  });

  it('is enforced by the database even for direct inserts', async () => {
    const a = await signedUp('dbprimary@example.com');
    await addContact(a.c, 'One');
    const db = await getApiDb();
    await expect(
      db.insert(trustedContacts).values({ userId: a.id, name: 'Dup', phone: '+15550009999', isPrimary: true }),
    ).rejects.toThrow();
  });
});

describe('cross-user isolation', () => {
  it("hides, and refuses to modify, another user's contacts with 404", async () => {
    const a = await signedUp('iso-a@example.com');
    const b = await signedUp('iso-b@example.com');
    const mine = await addContact(a.c, 'Alice Contact');
    const theirs = await addContact(b.c, 'Bob Contact');

    expect(JSON.stringify((await b.c.get('/api/contacts')).body)).not.toContain('Alice');
    expect((await b.c.get(`/api/contacts/${mine.id}`)).status).toBe(404);
    expect((await b.c.patch(`/api/contacts/${mine.id}`, { name: 'Hacked' })).status).toBe(404);
    expect((await b.c.del(`/api/contacts/${mine.id}`)).status).toBe(404);
    expect((await b.c.post(`/api/contacts/${mine.id}/primary`)).status).toBe(404);
    expect((await b.c.post(`/api/contacts/${mine.id}/verify/request`, {})).status).toBe(404);
    expect((await b.c.post(`/api/contacts/${mine.id}/verify/confirm`, { code: '123456' })).status).toBe(404);

    const res = await a.c.get(`/api/contacts/${mine.id}`);
    expect(res.body.contact.name).toBe('Alice Contact');
    expect((await a.c.get(`/api/contacts/${theirs.id}`)).status).toBe(404);
  });
});

describe('contact verification', () => {
  function fakeSender(channel: 'sms' | 'email', ok = true) {
    const sent: { to: string; code: string }[] = [];
    setVerificationSender(channel, {
      channel,
      send: async (to, code) => {
        if (ok) sent.push({ to, code });
        return ok;
      },
    });
    return sent;
  }
  const ageCode = async (contactId: string, patch: Partial<typeof contactVerificationCodes.$inferInsert>) => {
    const db = await getApiDb();
    await db.update(contactVerificationCodes).set(patch).where(eq(contactVerificationCodes.contactId, contactId));
  };

  it('answers 503 verification_not_configured and never verifies without a provider', async () => {
    setVerificationSender('sms', null);
    const a = await signedUp('v-none@example.com');
    const c = await addContact(a.c, 'NoProv');
    const res = await a.c.post(`/api/contacts/${c.id}/verify/request`, {});
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'verification_not_configured' });
    expect((await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: '000000' })).status).toBe(400);
    expect((await a.c.get(`/api/contacts/${c.id}`)).body.contact.verificationState).toBe('unverified');
  });

  it('verifies only after the correct code, stores the code hashed, and does not leak it', async () => {
    const sent = fakeSender('sms');
    const a = await signedUp('v-ok@example.com');
    const c = await addContact(a.c, 'Ok');
    const req = await a.c.post(`/api/contacts/${c.id}/verify/request`, {});
    expect(req.status).toBe(200);
    expect(JSON.stringify(req.body)).not.toContain(sent[0]!.code);
    expect(sent[0]!.to).toBe('+15551230000');

    const db = await getApiDb();
    const [row] = await db.select().from(contactVerificationCodes).where(eq(contactVerificationCodes.contactId, c.id));
    expect(row!.codeHash).not.toContain(sent[0]!.code);
    expect(row!.codeHash).toMatch(/^[0-9a-f]{64}$/);

    const wrong = sent[0]!.code === '000000' ? '000001' : '000000';
    const bad = await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: wrong });
    expect(bad.status).toBe(400);
    expect(bad.body.attemptsRemaining).toBe(MAX_CODE_ATTEMPTS - 1);
    expect((await a.c.get(`/api/contacts/${c.id}`)).body.contact.verificationState).toBe('unverified');

    const good = await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: sent[0]!.code });
    expect(good.status).toBe(200);
    expect(good.body.contact.verificationState).toBe('verified');
    expect(await db.select().from(contactVerificationCodes).where(eq(contactVerificationCodes.contactId, c.id))).toHaveLength(0);
    // The code is single use.
    expect((await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: sent[0]!.code })).status).toBe(400);
  });

  it('rejects an expired code', async () => {
    const sent = fakeSender('sms');
    const a = await signedUp('v-exp@example.com');
    const c = await addContact(a.c, 'Exp');
    await a.c.post(`/api/contacts/${c.id}/verify/request`, {});
    await ageCode(c.id, { expiresAt: new Date(Date.now() - 1000) });
    const res = await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: sent[0]!.code });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'code_expired' });
    expect((await a.c.get(`/api/contacts/${c.id}`)).body.contact.verificationState).toBe('unverified');
  });

  it('locks after the attempt limit, even for the correct code, until a new code is requested', async () => {
    const sent = fakeSender('sms');
    const a = await signedUp('v-att@example.com');
    const c = await addContact(a.c, 'Att');
    await a.c.post(`/api/contacts/${c.id}/verify/request`, {});
    const wrong = sent[0]!.code === '111111' ? '222222' : '111111';
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) {
      expect((await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: wrong })).status).toBe(400);
    }
    const locked = await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: sent[0]!.code });
    expect(locked.status).toBe(429);
    expect(locked.body).toEqual({ error: 'too_many_attempts' });
    expect((await a.c.get(`/api/contacts/${c.id}`)).body.contact.verificationState).toBe('unverified');

    // Resend cooldown applies, then a fresh code resets attempts.
    expect((await a.c.post(`/api/contacts/${c.id}/verify/request`, {})).status).toBe(429);
    await ageCode(c.id, { createdAt: new Date(Date.now() - RESEND_COOLDOWN_MS - 1000) });
    expect((await a.c.post(`/api/contacts/${c.id}/verify/request`, {})).status).toBe(200);
    expect((await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: sent[1]!.code })).status).toBe(200);
  });

  it('supports the email channel and reports provider send failures as 502', async () => {
    const a = await signedUp('v-mail@example.com');
    const noEmail = await addContact(a.c, 'NoEmail');
    fakeSender('email');
    expect((await a.c.post(`/api/contacts/${noEmail.id}/verify/request`, { channel: 'email' })).status).toBe(400);
    const withEmail = await addContact(a.c, 'Mail', { email: 'mail@example.com' });
    const sent = fakeSender('email');
    expect((await a.c.post(`/api/contacts/${withEmail.id}/verify/request`, { channel: 'email' })).status).toBe(200);
    expect(sent[0]!.to).toBe('mail@example.com');

    const other = await addContact(a.c, 'Fails');
    fakeSender('sms', false);
    expect((await a.c.post(`/api/contacts/${other.id}/verify/request`, {})).status).toBe(502);
    const db = await getApiDb();
    expect(await db.select().from(contactVerificationCodes).where(eq(contactVerificationCodes.contactId, other.id))).toHaveLength(0);
  });

  it('resets verification when the phone number changes', async () => {
    const sent = fakeSender('sms');
    const a = await signedUp('v-reset@example.com');
    const c = await addContact(a.c, 'Reset');
    await a.c.post(`/api/contacts/${c.id}/verify/request`, {});
    await a.c.post(`/api/contacts/${c.id}/verify/confirm`, { code: sent[0]!.code });
    const patched = await a.c.patch(`/api/contacts/${c.id}`, { phone: '+15559998888' });
    expect(patched.body.contact.verificationState).toBe('unverified');
  });
});
