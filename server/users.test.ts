// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { aiMemory, auditLogs, consentRecords, sessions, trustedContacts, users } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { CONSENT_PURPOSES } from '../api/_lib/validation/index.ts';
import { encryptField } from '../api/_lib/crypto.ts';
import { createApp } from './index.ts';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const KEY = Buffer.alloc(32, 7).toString('base64');
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
  const send = async (method: 'post' | 'put', path: string, body: unknown) =>
    absorb(
      await request(app)
        [method](path)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send(body as object),
    );
  const get = async (path: string) =>
    absorb(await request(app).get(path).set('X-Forwarded-For', ip).set('Cookie', cookie()));
  return { post: (p: string, b: unknown) => send('post', p, b), put: (p: string, b: unknown) => send('put', p, b), get, jar };
}

async function signedUp(email: string) {
  const c = await client();
  const res = await c.post('/api/auth/signup', { email, password: PASSWORD });
  expect(res.status).toBe(201);
  const db = await getApiDb();
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id };
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = KEY;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);

afterAll(() => {
  process.env = originalEnv;
});

describe('users API', () => {
  it('requires a session', async () => {
    expect((await request(app).get('/api/users/export')).status).toBe(401);
    expect((await request(app).get('/api/users/consents')).status).toBe(401);
  });

  it('exports only the caller\'s own data, decrypting fields, without secrets', async () => {
    const a = await signedUp('a@example.com');
    const b = await signedUp('b@example.com');
    const db = await getApiDb();
    await db.insert(trustedContacts).values({ userId: a.id, name: 'Alice Friend', phone: '+15550001' });
    await db.insert(trustedContacts).values({ userId: b.id, name: 'Bob Friend', phone: '+15550002' });
    await db.insert(aiMemory).values({ userId: a.id, contentEnc: encryptField('likes tea') });
    await db.insert(aiMemory).values({ userId: b.id, contentEnc: encryptField('secret-of-b') });

    const res = await a.c.get('/api/users/export');
    expect(res.status).toBe(200);
    expect(res.body.account.email).toBe('a@example.com');
    expect(res.body.trustedContacts.map((c: { name: string }) => c.name)).toEqual(['Alice Friend']);
    expect(res.body.aiMemory[0].content).toBe('likes tea');
    expect(res.body.encryptedFields).toBe('decrypted');
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('Bob');
    expect(text).not.toContain('secret-of-b');
    expect(text).not.toContain('argon2');
    expect(text).not.toMatch(/passwordHash|tokenHash|token_hash/);
  });

  it('excludes encrypted fields with a note when ENCRYPTION_KEY is missing', async () => {
    const a = await signedUp('nokey@example.com');
    const db = await getApiDb();
    await db.insert(aiMemory).values({ userId: a.id, contentEnc: encryptField('hidden') });
    delete process.env.ENCRYPTION_KEY;
    try {
      const res = await a.c.get('/api/users/export');
      expect(res.status).toBe(200);
      expect(res.body.encryptedFields).toBe('excluded');
      expect(res.body.note).toMatch(/excluded/);
      expect(res.body.aiMemory[0].content).toBeNull();
      expect(JSON.stringify(res.body)).not.toContain('hidden');
    } finally {
      process.env.ENCRYPTION_KEY = KEY;
    }
  });

  it('tracks consent per purpose, appends history and audits changes', async () => {
    const a = await signedUp('consent@example.com');
    const initial = await a.c.get('/api/users/consents');
    expect(initial.status).toBe(200);
    expect(initial.body.consents).toHaveLength(CONSENT_PURPOSES.length);
    expect(initial.body.consents.every((c: { state: string }) => c.state === 'not_set')).toBe(true);

    const put = await a.c.put('/api/users/consents', { purpose: 'ai_memory', state: 'granted', policyVersion: '1' });
    expect(put.status).toBe(200);
    const after = await a.c.get('/api/users/consents');
    const mem = after.body.consents.find((c: { purpose: string }) => c.purpose === 'ai_memory');
    expect(mem.state).toBe('granted');
    expect(mem.updatedAt).toBeTruthy();

    expect((await a.c.put('/api/users/consents', { purpose: 'bogus', state: 'granted', policyVersion: '1' })).status).toBe(400);
    const db = await getApiDb();
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.actorId, a.id));
    expect(logs.some((l) => l.action === 'consent.change')).toBe(true);
  });

  it('rejects consent changes without CSRF', async () => {
    const a = await signedUp('csrf@example.com');
    const res = await request(app)
      .put('/api/users/consents')
      .set('Origin', ORIGIN)
      .set('Cookie', [...a.c.jar].map(([k, v]) => `${k}=${v}`).join('; '))
      .send({ purpose: 'analytics', state: 'granted', policyVersion: '1' });
    expect(res.status).toBe(403);
  });

  it('rejects deletion with the wrong password and keeps the account', async () => {
    const a = await signedUp('keep@example.com');
    const res = await a.c.post('/api/users/delete', { password: 'wrong password here' });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'invalid_password' });
    const db = await getApiDb();
    expect(await db.select().from(users).where(eq(users.id, a.id))).toHaveLength(1);
  });

  it('deletes everything for the user, not others, and keeps a content-free audit entry', async () => {
    const a = await signedUp('gone@example.com');
    const b = await signedUp('stay@example.com');
    const db = await getApiDb();
    await db.insert(trustedContacts).values({ userId: a.id, name: 'Gone Friend', phone: '+15550003' });
    await db.insert(trustedContacts).values({ userId: b.id, name: 'Stay Friend', phone: '+15550004' });
    await db.insert(consentRecords).values({ userId: a.id, purpose: 'analytics', state: 'granted', policyVersion: '1' });

    const res = await a.c.post('/api/users/delete', { password: PASSWORD });
    expect(res.status).toBe(200);
    expect(await db.select().from(users).where(eq(users.id, a.id))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, a.id))).toHaveLength(0);
    expect(await db.select().from(trustedContacts).where(eq(trustedContacts.userId, a.id))).toHaveLength(0);
    expect(await db.select().from(consentRecords).where(eq(consentRecords.userId, a.id))).toHaveLength(0);
    expect(await db.select().from(trustedContacts).where(eq(trustedContacts.userId, b.id))).toHaveLength(1);

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.targetId, a.id));
    const del = logs.find((l) => l.action === 'user.delete' && l.result.startsWith('success'));
    expect(del).toBeTruthy();
    expect(del!.actorId).toBeNull();
    expect(JSON.stringify(logs)).not.toContain('gone@example.com');

    expect((await a.c.get('/api/users/export')).status).toBe(401);
  });
});
