// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { aiMemory, users } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { getApprovedMemoryForPrompt } from '../api/_lib/memory/index.ts';
import { createApp } from './index.ts';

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
    put: (p: string, b?: unknown) => send('put', p, b),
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

type C = Awaited<ReturnType<typeof client>>;
const setConsent = (c: C, state: 'granted' | 'revoked') =>
  c.put('/api/users/consents', { purpose: 'ai_memory', state, policyVersion: 'v1' });
async function propose(c: C, text: string, category = 'preference') {
  const res = await c.post('/api/memory/proposals', { category, text });
  expect(res.status).toBe(201);
  return res.body.item as { id: string };
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);
afterAll(() => {
  process.env = { ...originalEnv };
});

describe('AI memory', () => {
  it('requires a session and a granted consent', async () => {
    expect((await request(app).get('/api/memory')).status).toBe(401);
    const { c } = await signedUp('mem1@example.com');
    for (const res of [
      await c.get('/api/memory'),
      await c.post('/api/memory/proposals', { category: 'preference', text: 'x' }),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'consent_required' });
    }
    await setConsent(c, 'revoked');
    expect((await c.get('/api/memory')).status).toBe(403);
  });

  it('propose, approve, and only approved items reach the prompt helper', async () => {
    const { c, id } = await signedUp('mem2@example.com');
    await setConsent(c, 'granted');
    const db = await getApiDb();
    const item = await propose(c, 'Likes walking home before dark');
    let list = (await c.get('/api/memory')).body;
    expect(list.items).toHaveLength(0);
    expect(list.proposals).toHaveLength(1);
    expect(await getApprovedMemoryForPrompt(id, db)).toEqual([]);

    const ok = await c.post(`/api/memory/${item.id}/approve`);
    expect(ok.status).toBe(200);
    list = (await c.get('/api/memory')).body;
    expect(list.items[0].text).toBe('Likes walking home before dark');
    expect(list.proposals).toHaveLength(0);
    expect(await getApprovedMemoryForPrompt(id, db)).toEqual(['Likes walking home before dark']);

    const second = await propose(c, 'Pending only');
    expect(await getApprovedMemoryForPrompt(id, db)).toEqual(['Likes walking home before dark']);
    expect((await c.post(`/api/memory/${second.id}/reject`)).status).toBe(200);
    expect((await c.get('/api/memory')).body.proposals).toHaveLength(0);
    expect((await c.post(`/api/memory/${item.id}/reject`)).status).toBe(409);
  });

  it('sensitive categories need explicit confirmation', async () => {
    const { c } = await signedUp('mem3@example.com');
    await setConsent(c, 'granted');
    const item = await propose(c, 'Has migraines', 'health');
    expect((await c.get('/api/memory')).body.proposals[0].sensitive).toBe(true);
    const no = await c.post(`/api/memory/${item.id}/approve`);
    expect(no.status).toBe(400);
    expect(no.body.error).toBe('sensitive_confirmation_required');
    expect((await c.post(`/api/memory/${item.id}/approve`, { confirmSensitive: true })).status).toBe(200);
  });

  it('validates input and caps the prompt helper', async () => {
    const { c, id } = await signedUp('mem4@example.com');
    await setConsent(c, 'granted');
    expect((await c.post('/api/memory/proposals', { category: 'bogus', text: 'x' })).status).toBe(400);
    expect((await c.post('/api/memory/proposals', { category: 'other', text: 'y'.repeat(301) })).status).toBe(400);
    for (const t of ['aaaaa', 'bbbbb', 'ccccc']) {
      const it = await propose(c, t);
      await c.post(`/api/memory/${it.id}/approve`);
    }
    const db = await getApiDb();
    expect(await getApprovedMemoryForPrompt(id, db, { maxItems: 2 })).toHaveLength(2);
    expect(await getApprovedMemoryForPrompt(id, db, { maxChars: 10 })).toHaveLength(2);
  });

  it('edits, deletes one and deletes all', async () => {
    const { c } = await signedUp('mem5@example.com');
    await setConsent(c, 'granted');
    const a = await propose(c, 'one');
    const b = await propose(c, 'two');
    await c.post(`/api/memory/${a.id}/approve`);
    const edited = await c.patch(`/api/memory/${a.id}`, { text: 'one edited' });
    expect(edited.status).toBe(200);
    expect(edited.body.item.text).toBe('one edited');
    expect(edited.body.item.status).toBe('approved');
    expect((await c.patch(`/api/memory/${a.id}`, { text: '' })).status).toBe(400);
    expect((await c.del(`/api/memory/${b.id}`)).status).toBe(200);
    expect((await c.del(`/api/memory/${b.id}`)).status).toBe(404);
    expect((await c.del('/api/memory')).body).toEqual({ ok: true, deleted: 1 });
    const list = (await c.get('/api/memory')).body;
    expect(list.items).toHaveLength(0);
    expect(list.proposals).toHaveLength(0);
  });

  it('revoking consent hides memory, drops proposals and allows delete-all', async () => {
    const { c, id } = await signedUp('mem6@example.com');
    await setConsent(c, 'granted');
    const db = await getApiDb();
    const a = await propose(c, 'kept');
    await c.post(`/api/memory/${a.id}/approve`);
    await propose(c, 'pending');
    const res = await setConsent(c, 'revoked');
    expect(res.body.memory).toEqual({ approvedRemaining: 1, offerDelete: true });
    expect(await getApprovedMemoryForPrompt(id, db)).toEqual([]);
    expect((await c.get('/api/memory')).status).toBe(403);
    expect((await c.post(`/api/memory/${a.id}/approve`)).status).toBe(403);
    expect((await c.del('/api/memory')).body.deleted).toBe(1);
    // Re-granting does not resurrect anything.
    await setConsent(c, 'granted');
    expect((await c.get('/api/memory')).body.items).toHaveLength(0);
  });

  it('isolates users: 404 for another user\'s item, helper returns only own', async () => {
    const A = await signedUp('mem7a@example.com');
    const B = await signedUp('mem7b@example.com');
    await setConsent(A.c, 'granted');
    await setConsent(B.c, 'granted');
    const item = await propose(A.c, 'secret of A');
    await A.c.post(`/api/memory/${item.id}/approve`);
    for (const res of [
      await B.c.post(`/api/memory/${item.id}/approve`),
      await B.c.post(`/api/memory/${item.id}/reject`),
      await B.c.patch(`/api/memory/${item.id}`, { text: 'hijack' }),
      await B.c.del(`/api/memory/${item.id}`),
    ]) {
      expect(res.status).toBe(404);
    }
    expect((await B.c.get('/api/memory')).body.items).toHaveLength(0);
    const db = await getApiDb();
    expect(await getApprovedMemoryForPrompt(B.id, db)).toEqual([]);
    expect(await getApprovedMemoryForPrompt(A.id, db)).toEqual(['secret of A']);
    await B.c.del('/api/memory');
    expect((await A.c.get('/api/memory')).body.items).toHaveLength(1);
  });

  it('stores content encrypted and requires CSRF for writes', async () => {
    const { c, id } = await signedUp('mem8@example.com');
    await setConsent(c, 'granted');
    await propose(c, 'plaintext-marker-xyz');
    const db = await getApiDb();
    const rows = await db.select().from(aiMemory).where(eq(aiMemory.userId, id));
    expect(rows).toHaveLength(1);
    expect(Buffer.from(rows[0]!.contentEnc).toString('utf8')).not.toContain('plaintext-marker-xyz');
    const noCsrf = await request(app)
      .post('/api/memory/proposals')
      .set('Origin', ORIGIN)
      .set('Cookie', c.cookie())
      .send({ category: 'other', text: 'x' });
    expect(noCsrf.status).toBe(403);
  });
});
