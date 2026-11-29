// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { consentRecords, conversations, messages, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { chatContextProviders } from '../api/_lib/conversations/chatPersistence.js';
import type { LlmClient } from './llmClient.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
const REPLY = 'stub-reply-zebra-quartz';
const USER_TEXT = 'my-private-sentence-marmalade';

let app: ReturnType<typeof createApp>;
let configured = true;
const seenContext: (string[] | undefined)[] = [];
const llm: LlmClient = {
  isConfigured: () => configured,
  complete: async (_m, opts) => {
    seenContext.push(opts?.context);
    return REPLY;
  },
};
let ipCounter = 0;
const nextIp = () => `10.8.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  const get = async (path: string) => absorb(await request(app).get(path).set('X-Forwarded-For', ip).set('Cookie', cookie()));
  return {
    get,
    post: (p: string, b?: unknown) => send('post', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    del: (p: string) => send('delete', p),
    cookie,
    ip,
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

async function putConsent(c: Client, state: 'granted' | 'revoked') {
  const res = await request(app)
    .put('/api/users/consents')
    .set('X-Forwarded-For', c.ip)
    .set('Origin', ORIGIN)
    .set('Cookie', c.cookie())
    .set('x-csrf-token', /sg_csrf=([^;]+)/.exec(c.cookie())?.[1] ?? '')
    .send({ purpose: 'conversation_history', state, policyVersion: '1' });
  expect(res.status).toBe(200);
}

const chatBody = (extra: object = {}) => ({ messages: [{ role: 'user', content: USER_TEXT }], ...extra });

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN], llm });
}, 90000);

afterAll(() => {
  process.env = originalEnv;
});

describe('conversation CRUD', () => {
  it('requires a session', async () => {
    expect((await request(app).get('/api/conversations')).status).toBe(401);
  });

  it('creates, lists, renames, reads and deletes; validates input', async () => {
    const a = await signedUp('conv-crud@example.com');
    const created = await a.c.post('/api/conversations', {});
    expect(created.status).toBe(201);
    const id = created.body.conversation.id as string;
    expect(created.body.conversation.title).toBe('New conversation');
    expect((await a.c.get('/api/conversations')).body.conversations).toHaveLength(1);
    expect((await a.c.patch(`/api/conversations/${id}`, { title: '  Trip plans ' })).body.conversation.title).toBe('Trip plans');
    expect((await a.c.patch(`/api/conversations/${id}`, { title: '' })).status).toBe(400);
    expect((await a.c.patch(`/api/conversations/${id}`, { title: 'x', extra: 1 })).status).toBe(400);
    expect((await a.c.get(`/api/conversations/${id}`)).body.conversation.title).toBe('Trip plans');
    expect((await a.c.del(`/api/conversations/${id}`)).status).toBe(204);
    expect((await a.c.get(`/api/conversations/${id}`)).status).toBe(404);
    expect((await a.c.get('/api/conversations/not-a-uuid')).status).toBe(404);
  });

  it("hides other users' conversations (404 on every verb)", async () => {
    const a = await signedUp('conv-iso-a@example.com');
    const b = await signedUp('conv-iso-b@example.com');
    const id = (await a.c.post('/api/conversations', { title: 'Private' })).body.conversation.id as string;
    expect((await b.c.get(`/api/conversations/${id}`)).status).toBe(404);
    expect((await b.c.get(`/api/conversations/${id}/messages`)).status).toBe(404);
    expect((await b.c.patch(`/api/conversations/${id}`, { title: 'Hacked' })).status).toBe(404);
    expect((await b.c.del(`/api/conversations/${id}`)).status).toBe(404);
    expect((await b.c.get('/api/conversations')).body.conversations).toHaveLength(0);
    expect((await a.c.get(`/api/conversations/${id}`)).body.conversation.title).toBe('Private');
  });

  it('delete-all removes only the caller’s conversations and messages', async () => {
    const a = await signedUp('conv-all-a@example.com');
    const b = await signedUp('conv-all-b@example.com');
    await putConsent(a.c, 'granted');
    await putConsent(b.c, 'granted');
    await a.c.post('/api/chat', chatBody({ save: true }));
    await a.c.post('/api/chat', chatBody({ save: true }));
    await b.c.post('/api/chat', chatBody({ save: true }));
    const del = await a.c.del('/api/conversations');
    expect(del.status).toBe(200);
    expect(del.body.deleted).toBe(2);
    expect((await a.c.get('/api/conversations')).body.conversations).toHaveLength(0);
    expect((await b.c.get('/api/conversations')).body.conversations).toHaveLength(1);
    const db = await getApiDb();
    const left = await db.select().from(conversations).where(eq(conversations.userId, a.id));
    expect(left).toHaveLength(0);
  });
});

describe('POST /api/chat persistence', () => {
  it('keeps the anonymous contract and persists nothing', async () => {
    const db = await getApiDb();
    const before = (await db.select().from(messages)).length;
    const res = await request(app).post('/api/chat').send(chatBody({ save: true }));
    expect(res.status).toBe(200);
    expect(res.body.reply).toBe(REPLY);
    expect(res.body.saved).toBe(false);
    const plain = await request(app).post('/api/chat').send(chatBody());
    expect(plain.body).toEqual({ reply: REPLY });
    expect((await db.select().from(messages)).length).toBe(before);
  });

  it('keeps 400 / 503 / 502 behaviour', async () => {
    expect((await request(app).post('/api/chat').send({ messages: [] })).status).toBe(400);
    expect((await request(app).post('/api/chat').send(chatBody({ conversationId: 'nope' }))).status).toBe(400);
    configured = false;
    expect((await request(app).post('/api/chat').send(chatBody())).body.error).toBe('ai_not_configured');
    configured = true;
    const failing = createApp({
      allowedOrigins: [ORIGIN],
      llm: { isConfigured: () => true, complete: async () => { throw new Error('x'); } },
    });
    const res = await request(failing).post('/api/chat').send(chatBody());
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('ai_unavailable');
  });

  it('does not save without consent (default off)', async () => {
    const a = await signedUp('conv-noconsent@example.com');
    const res = await a.c.post('/api/chat', chatBody({ save: true }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ reply: REPLY, saved: false, reason: 'consent_not_granted' });
    expect((await a.c.get('/api/conversations')).body.conversations).toHaveLength(0);
  });

  it('saves encrypted messages when signed in and opted in, then supports pagination and revocation', async () => {
    const a = await signedUp('conv-save@example.com');
    await putConsent(a.c, 'granted');
    const first = await a.c.post('/api/chat', chatBody({ save: true }));
    expect(first.body).toMatchObject({ reply: REPLY, saved: true });
    const convId = first.body.conversationId as string;
    const second = await a.c.post('/api/chat', chatBody({ conversationId: convId }));
    expect(second.body.conversationId).toBe(convId);

    const all = await a.c.get(`/api/conversations/${convId}/messages`);
    expect(all.body.total).toBe(4);
    expect(all.body.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(all.body.messages[0].content).toBe(USER_TEXT);
    expect(all.body.messages[1].content).toBe(REPLY);
    const page = await a.c.get(`/api/conversations/${convId}/messages?limit=3`);
    expect(page.body.messages).toHaveLength(3);
    expect(page.body.nextOffset).toBe(3);
    const page2 = await a.c.get(`/api/conversations/${convId}/messages?limit=3&offset=3`);
    expect(page2.body.messages).toHaveLength(1);
    expect(page2.body.nextOffset).toBeNull();
    expect((await a.c.get(`/api/conversations/${convId}/messages?limit=0`)).status).toBe(400);

    // Encrypted at rest.
    const db = await getApiDb();
    const rows = await db.select().from(messages).where(eq(messages.conversationId, convId));
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      const raw = Buffer.from(r.contentEnc);
      for (const enc of ['utf8', 'latin1', 'hex', 'base64'] as const) {
        const text = raw.toString(enc);
        expect(text).not.toContain(USER_TEXT);
        expect(text).not.toContain(REPLY);
      }
    }

    // Revoking stops saving.
    await putConsent(a.c, 'revoked');
    const after = await a.c.post('/api/chat', chatBody({ conversationId: convId }));
    expect(after.body).toMatchObject({ saved: false, reason: 'consent_not_granted' });
    expect((await a.c.get(`/api/conversations/${convId}/messages`)).body.total).toBe(4);
  });

  it("404s on another user's conversationId and requires CSRF when saving", async () => {
    const a = await signedUp('conv-chat-a@example.com');
    const b = await signedUp('conv-chat-b@example.com');
    await putConsent(a.c, 'granted');
    await putConsent(b.c, 'granted');
    const convId = (await a.c.post('/api/conversations', {})).body.conversation.id as string;
    const res = await b.c.post('/api/chat', chatBody({ conversationId: convId }));
    expect(res.status).toBe(404);
    expect((await a.c.get(`/api/conversations/${convId}/messages`)).body.total).toBe(0);

    const noCsrf = await request(app)
      .post('/api/chat')
      .set('Origin', ORIGIN)
      .set('Cookie', a.c.cookie())
      .send(chatBody({ save: true }));
    expect(noCsrf.status).toBe(403);
  });

  it('passes registered context provider output to the LLM for signed-in users only', async () => {
    const a = await signedUp('conv-ctx@example.com');
    chatContextProviders.push(() => 'ctx-from-provider');
    try {
      seenContext.length = 0;
      await a.c.post('/api/chat', chatBody());
      await request(app).post('/api/chat').send(chatBody());
      expect(seenContext).toEqual([['ctx-from-provider'], undefined]);
    } finally {
      chatContextProviders.length = 0;
    }
  });
});

describe('account deletion', () => {
  it('cascades to saved conversations', async () => {
    const a = await signedUp('conv-del@example.com');
    await putConsent(a.c, 'granted');
    await a.c.post('/api/chat', chatBody({ save: true }));
    expect((await a.c.post('/api/users/delete', { password: PASSWORD })).status).toBe(200);
    const db = await getApiDb();
    expect(await db.select().from(conversations).where(eq(conversations.userId, a.id))).toHaveLength(0);
    expect(await db.select().from(consentRecords).where(eq(consentRecords.userId, a.id))).toHaveLength(0);
  });
});
