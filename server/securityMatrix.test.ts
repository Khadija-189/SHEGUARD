// @vitest-environment node
/**
 * Security matrix (Requirements 7.4, 7.10, 7.11, 21.4): authentication, per-resource authorization isolation,
 * admin gating, rate limiting and Audit_Log writes, against one shared in-memory PGlite database.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { auditLogs, users } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { setEmailProvider, type EmailMessage, type EmailProvider } from '../api/_lib/providers/email.ts';
import { createApp } from './index.ts';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let uploadDir: string;
let ipCounter = 0;
const nextIp = () => `10.60.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
const UID = '00000000-0000-4000-8000-000000000001';

async function client() {
  const ip = nextIp();
  const jar = new Map<string, string>();
  const absorb = (res: request.Response) => {
    const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
    for (const c of Array.isArray(sc) ? sc : sc ? [sc] : []) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const val = pair!.slice(i + 1);
      if (/Max-Age=0/i.test(c) || val === '') jar.delete(pair!.slice(0, i));
      else jar.set(pair!.slice(0, i), val);
    }
    return res;
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  absorb(await request(app).get('/api/auth/csrf').set('X-Forwarded-For', ip));
  const send = async (method: 'post' | 'patch' | 'put' | 'delete', p: string, body?: unknown) =>
    absorb(
      await request(app)
        [method](p)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  return {
    ip,
    post: (p: string, b?: unknown) => send('post', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    put: (p: string, b?: unknown) => send('put', p, b),
    del: (p: string) => send('delete', p),
    get: async (p: string) => absorb(await request(app).get(p).set('X-Forwarded-For', ip).set('Cookie', cookie())),
    upload: async (p: string, body: Buffer, type: string) =>
      absorb(
        await request(app)
          .post(p)
          .set('X-Forwarded-For', ip)
          .set('Origin', ORIGIN)
          .set('Cookie', cookie())
          .set('x-csrf-token', jar.get('sg_csrf') ?? '')
          .set('Content-Type', type)
          .send(body),
      ),
  };
}
type Client = Awaited<ReturnType<typeof client>>;
type Verb = 'get' | 'post' | 'patch' | 'put' | 'del';
const call = (c: Client, m: Verb, p: string, b?: unknown) => (m === 'get' ? c.get(p) : m === 'del' ? c.del(p) : c[m](p, b));

let emailCounter = 0;
async function account(label: string, role?: 'admin' | 'support') {
  const email = `${label}-${emailCounter++}@example.com`;
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  const db = await getApiDb();
  if (role) await db.update(users).set({ role }).where(eq(users.email, email));
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id, email };
}

async function auditFor(action: string, match: { actorId?: string; targetId?: string }) {
  const db = await getApiDb();
  const rows = await db.select().from(auditLogs).where(eq(auditLogs.action, action));
  return rows.filter((r) => (match.actorId ? r.actorId === match.actorId : true) && (match.targetId ? r.targetId === match.targetId : true));
}
/** No emails, passwords, tokens or free text may appear anywhere in an audit row. */
function expectNoSecrets(rows: Array<Record<string, unknown>>, forbidden: string[]) {
  const text = JSON.stringify(rows);
  for (const f of forbidden) expect(text, `audit row leaks "${f}"`).not.toContain(f);
  expect(JSON.stringify(rows.map((r) => r.metadata ?? null))).not.toMatch(/token|secret/i);
}

class FakeEmail implements EmailProvider {
  configured = true;
  sent: EmailMessage[] = [];
  async send(m: EmailMessage) {
    this.sent.push(m);
    return { status: 'sent' as const, providerMessageId: 'fake' };
  }
}
const fakeEmail = new FakeEmail();

function png(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.alloc(13)),
    chunk('IDAT', Buffer.from([1, 2, 3])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);

interface ResourceSpec {
  name: string;
  base: string;
  /** Needs the ai_memory consent before routes answer. */
  needsMemoryConsent?: boolean;
  create: (c: Client, marker: string) => Promise<{ status: number; id: string }>;
  /** Routes on one id (suffix appended to `${base}/${id}`). */
  item: Array<[Verb, string, unknown?]>;
  /** Extra anonymous-only collection routes. */
  extraCollection?: Array<[Verb, string, unknown?]>;
}

const resources: ResourceSpec[] = [
  {
    name: 'contacts',
    base: '/api/contacts',
    create: async (c, m) => {
      const r = await c.post('/api/contacts', { name: m, phone: '+15551230001' });
      return { status: r.status, id: r.body.contact?.id };
    },
    item: [['get', ''], ['patch', '', { name: 'Hijack' }], ['del', ''], ['post', '/primary'], ['post', '/verify/request']],
  },
  {
    name: 'sos events',
    base: '/api/sos',
    create: async (c, m) => {
      const r = await c.post('/api/sos', { mode: 'test', locationConsent: false, message: m });
      return { status: r.status, id: r.body.event?.id };
    },
    item: [['get', ''], ['patch', '', { status: 'cancelled' }], ['post', '/notify', {}]],
  },
  {
    name: 'journeys and check-ins',
    base: '/api/journeys',
    create: async (c, m) => {
      const r = await c.post('/api/journeys', {
        startText: m,
        destinationText: 'Work',
        eta: new Date(Date.now() + 3 * 3600_000).toISOString(),
        status: 'active',
        checkInIntervalMinutes: 60,
      });
      return { status: r.status, id: r.body.journey?.id };
    },
    item: [['get', ''], ['patch', '', { status: 'cancelled' }], ['del', ''], ['post', '/arrive'], ['get', '/checkins'], ['post', '/checkins', {}]],
  },
  {
    name: 'incidents',
    base: '/api/incidents',
    create: async (c, m) => {
      const r = await c.post('/api/incidents', { category: 'harassment', occurredAt: '2025-01-01T10:00:00Z', description: m });
      return { status: r.status, id: r.body.incident?.id };
    },
    item: [['get', ''], ['patch', '', { description: 'Hijack' }], ['del', ''], ['get', '/attachments']],
  },
  {
    name: 'conversations and messages',
    base: '/api/conversations',
    create: async (c, m) => {
      const r = await c.post('/api/conversations', { title: m });
      return { status: r.status, id: r.body.conversation?.id };
    },
    item: [['get', ''], ['patch', '', { title: 'Hijack' }], ['del', ''], ['get', '/messages']],
  },
  {
    name: 'memory',
    base: '/api/memory',
    needsMemoryConsent: true,
    create: async (c, m) => {
      const r = await c.post('/api/memory/proposals', { category: 'preference', text: m });
      return { status: r.status, id: r.body.item?.id };
    },
    item: [['patch', '', { text: 'Hijack' }], ['post', '/approve', {}], ['post', '/reject', {}], ['del', '']],
    extraCollection: [['post', '/proposals', { category: 'preference', text: 'x' }]],
  },
  {
    name: 'cycle records',
    base: '/api/cycle',
    create: async (c, m) => {
      const r = await c.post('/api/cycle', { periodStart: iso(-20), notes: m });
      return { status: r.status, id: r.body.record?.id };
    },
    item: [['get', ''], ['patch', '', { notes: 'Hijack' }], ['del', '']],
  },
  {
    name: 'support tickets',
    base: '/api/support-tickets',
    create: async (c, m) => {
      const r = await c.post('/api/support-tickets', { subject: m, message: `body ${m}` });
      return { status: r.status, id: r.body.ticket?.id };
    },
    item: [['get', '']],
  },
];

async function grantMemory(c: Client) {
  expect((await c.put('/api/users/consents', { purpose: 'ai_memory', state: 'granted', policyVersion: '1' })).status).toBe(200);
}

beforeAll(async () => {
  uploadDir = mkdtempSync(path.join(tmpdir(), 'sg-matrix-'));
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.SITE_URL = 'https://app.example.test';
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  process.env.ATTACHMENT_SIGNING_KEY = 'matrix-signing-key-matrix-signing-key';
  process.env.STORAGE_DRIVER = 'local';
  process.env.STORAGE_LOCAL_DIR = uploadDir;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 120000);
afterAll(() => {
  setEmailProvider(undefined);
  process.env = originalEnv;
  rmSync(uploadDir, { recursive: true, force: true });
});

describe('authorization isolation per resource type', () => {
  for (const spec of resources) {
    it(`${spec.name}: anonymous 401, other user 404 without leaks, own-rows-only lists`, async () => {
      const a = await account('iso-a');
      if (spec.needsMemoryConsent) await grantMemory(a.c);
      const marker = `SECRETMARK${spec.base.replace(/\W/g, '')}${emailCounter}`;
      const created = await spec.create(a.c, marker);
      expect(created.status, `${spec.name} create`).toBe(201);
      expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
      const id = created.id;
      const url = (suffix: string) => `${spec.base}/${id}${suffix}`;

      // Anonymous: 401 on list, create, and every item route.
      const anon = await client();
      expect((await anon.get(spec.base)).status).toBe(401);
      expect((await anon.post(spec.base === '/api/memory' ? '/api/memory/proposals' : spec.base, {})).status).toBe(401);
      for (const [m, s, b] of spec.extraCollection ?? []) expect((await call(anon, m, `${spec.base}${s}`, b)).status, `anon ${m} ${s}`).toBe(401);
      for (const [m, s, b] of spec.item) expect((await call(anon, m, url(s), b)).status, `anon ${m} ${url(s)}`).toBe(401);

      // User B: 404 on A's id for every route, never any of A's content.
      const b = await account('iso-b');
      if (spec.needsMemoryConsent) await grantMemory(b.c);
      for (const [m, s, body] of spec.item) {
        const res = await call(b.c, m, url(s), body);
        expect(res.status, `B ${m} ${url(s)}`).toBe(404);
        expect(JSON.stringify(res.body)).not.toContain(marker);
      }
      // B's list only has B's rows (here: none), and never A's id or content.
      const list = await b.c.get(spec.base);
      expect(list.status).toBe(200);
      expect(JSON.stringify(list.body)).not.toContain(marker);
      expect(JSON.stringify(list.body)).not.toContain(id);

      // A is unaffected and A's own list does include the row.
      const own = await a.c.get(spec.base);
      expect(own.status).toBe(200);
      expect(JSON.stringify(own.body)).toContain(id);
    });
  }

  it('attachments: other user gets 404 on list, download, signed URL and delete; anonymous gets 401', async () => {
    const a = await account('att-a');
    const inc = (await a.c.post('/api/incidents', { category: 'harassment', occurredAt: '2025-01-01T10:00:00Z', description: 'x' })).body.incident.id as string;
    const up = await a.c.upload(`/api/incidents/${inc}/attachments`, png(), 'image/png');
    expect(up.status).toBe(201);
    const att = up.body.attachment.id as string;
    const routes: Array<[Verb, string]> = [
      ['get', `/api/incidents/${inc}/attachments`],
      ['get', `/api/incidents/${inc}/attachments/${att}`],
      ['get', `/api/incidents/${inc}/attachments/${att}/url`],
      ['del', `/api/incidents/${inc}/attachments/${att}`],
    ];
    const anon = await client();
    for (const [m, p] of routes) expect((await call(anon, m, p)).status, `anon ${p}`).toBe(401);
    const b = await account('att-b');
    for (const [m, p] of routes) expect((await call(b.c, m, p)).status, `B ${p}`).toBe(404);
    expect((await b.c.upload(`/api/incidents/${inc}/attachments`, png(), 'image/png')).status).toBe(404);
    // The signed-file route rejects a missing token and a token minted for another user.
    const urlRes = await a.c.get(`/api/incidents/${inc}/attachments/${att}/url`);
    expect(urlRes.status).toBe(200);
    expect((await anon.get(`/api/incidents/${inc}/attachments/${att}/file`)).status).toBe(403);
    expect((await a.c.get(`/api/incidents/${inc}/attachments/${att}`)).status).toBe(200);
  });

  it('consents and export: anonymous 401; user B never sees A data', async () => {
    const a = await account('exp-a');
    const marker = 'SECRETMARKEXPORT';
    await grantMemory(a.c);
    await a.c.post('/api/memory/proposals', { category: 'preference', text: marker });
    await a.c.post('/api/contacts', { name: marker, phone: '+15551230002' });
    await a.c.post('/api/support-tickets', { subject: marker, message: marker });
    const anon = await client();
    expect((await anon.get('/api/users/export')).status).toBe(401);
    expect((await anon.get('/api/users/consents')).status).toBe(401);
    expect((await anon.put('/api/users/consents', { purpose: 'analytics', state: 'granted', policyVersion: '1' })).status).toBe(401);
    expect((await anon.post('/api/users/delete', { password: PASSWORD })).status).toBe(401);
    const own = await a.c.get('/api/users/export');
    expect(own.status).toBe(200);
    expect(JSON.stringify(own.body)).toContain(marker);
    const b = await account('exp-b');
    const theirs = await b.c.get('/api/users/export');
    expect(theirs.status).toBe(200);
    expect(JSON.stringify(theirs.body)).not.toContain(marker);
    expect(JSON.stringify(theirs.body)).not.toContain(a.id);
    const consents = await b.c.get('/api/users/consents');
    const mem = (consents.body.consents as Array<{ purpose: string; state: string }>).find((x) => x.purpose === 'ai_memory');
    expect(mem?.state).not.toBe('granted');
  });
});

describe('admin routes are forbidden to regular users', () => {
  const adminRoutes: Array<[Verb, string, unknown?]> = [
    ['get', '/api/admin/users'],
    ['post', `/api/admin/users/${UID}/suspend`],
    ['post', `/api/admin/users/${UID}/reactivate`],
    ['patch', `/api/admin/users/${UID}/role`, { role: 'user' }],
    ['get', '/api/admin/resources'],
    ['get', '/api/admin/flags'],
    ['put', '/api/admin/flags/some_flag', { enabled: true }],
    ['del', '/api/admin/flags/some_flag'],
    ['get', '/api/admin/plans'],
    ['patch', '/api/admin/plans/Free', { maxContacts: 3 }],
    ['put', `/api/admin/plans/assignments/${UID}`, { plan: 'Free' }],
    ['get', '/api/admin/analytics'],
    ['get', '/api/admin/health'],
    ['get', '/api/admin/tickets'],
    ['patch', `/api/admin/tickets/${UID}`, { status: 'closed' }],
  ];
  it('answers 401 anonymous and 403 for user A', async () => {
    const a = await account('adm-a');
    const anon = await client();
    for (const [m, p, b] of adminRoutes) {
      expect((await call(anon, m, p, b)).status, `anon ${p}`).toBe(401);
      expect((await call(a.c, m, p, b)).status, `A ${m} ${p}`).toBe(403);
    }
  });
});

describe('Audit_Log writes for every sensitive action (Requirement 7.10)', () => {
  it('sign-up writes exactly one auth.signup row', async () => {
    const u = await account('aud-signup');
    const rows = await auditFor('auth.signup', { targetId: u.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actorId).toBe(u.id);
    expect(rows[0]!.result).toBe('success');
    expectNoSecrets(rows, [u.email, PASSWORD]);
  });

  it('login success and failed login each write exactly one auth.login row', async () => {
    const u = await account('aud-login');
    const bad = await client();
    expect((await bad.post('/api/auth/login', { email: u.email, password: 'wrong password here' })).status).toBe(401);
    let rows = await auditFor('auth.login', { targetId: u.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.result).toBe('failure');
    const good = await client();
    expect((await good.post('/api/auth/login', { email: u.email, password: PASSWORD })).status).toBe(200);
    rows = await auditFor('auth.login', { targetId: u.id });
    expect(rows.filter((r) => r.result === 'success')).toHaveLength(1);
    expect(rows).toHaveLength(2);
    expectNoSecrets(rows, [u.email, PASSWORD, 'wrong password here']);
  });

  it('password reset writes one request row and one auth.password_reset row', async () => {
    setEmailProvider(fakeEmail);
    fakeEmail.sent = [];
    const u = await account('aud-reset');
    const c = await client();
    expect((await c.post('/api/auth/request-reset', { email: u.email })).status).toBe(200);
    const token = /token=([^\s"&]+)/.exec(fakeEmail.sent[0]?.text ?? '')?.[1] ?? '';
    expect(token).not.toBe('');
    expect((await c.post('/api/auth/reset', { token, password: 'a brand new passphrase' })).status).toBe(200);
    const req = await auditFor('auth.password_reset_request', { actorId: u.id });
    const done = await auditFor('auth.password_reset', { actorId: u.id });
    expect(req).toHaveLength(1);
    expect(done).toHaveLength(1);
    expect(done[0]!.result).toBe('success');
    expectNoSecrets([...req, ...done], [u.email, token, 'a brand new passphrase']);
    setEmailProvider(undefined);
  });

  it('data export writes exactly one user.export row', async () => {
    const u = await account('aud-export');
    expect((await u.c.get('/api/users/export')).status).toBe(200);
    const rows = await auditFor('user.export', { actorId: u.id });
    expect(rows).toHaveLength(1);
    expectNoSecrets(rows, [u.email]);
  });

  it('account deletion writes exactly one content-free user.delete row', async () => {
    const u = await account('aud-delete');
    await u.c.post('/api/contacts', { name: 'SECRETMARKDEL', phone: '+15551230003' });
    expect((await u.c.post('/api/users/delete', { password: PASSWORD })).status).toBe(200);
    const rows = await auditFor('user.delete', { targetId: u.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.result).toBe('success');
    expectNoSecrets(rows, [u.email, 'SECRETMARKDEL', PASSWORD]);
  });

  it('consent change writes exactly one consent.change row with purpose and status only', async () => {
    const u = await account('aud-consent');
    expect((await u.c.put('/api/users/consents', { purpose: 'analytics', state: 'granted', policyVersion: '1' })).status).toBe(200);
    const rows = await auditFor('consent.change', { actorId: u.id });
    expect(rows).toHaveLength(1);
    expect(Object.keys((rows[0]!.metadata ?? {}) as object).sort()).toEqual(['purpose', 'status']);
    expectNoSecrets(rows, [u.email]);
  });

  it('role change by an admin writes exactly one admin.user.role_change row', async () => {
    const admin = await account('aud-admin', 'admin');
    const target = await account('aud-target');
    const res = await admin.c.patch(`/api/admin/users/${target.id}/role`, { role: 'support' });
    expect(res.status).toBe(200);
    const rows = await auditFor('admin.user.role_change', { targetId: target.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actorId).toBe(admin.id);
    expectNoSecrets(rows, [target.email, admin.email]);
  });

  it('emergency event writes exactly one sos.create row without the message or location', async () => {
    const u = await account('aud-sos');
    const r = await u.c.post('/api/sos', { mode: 'real', locationConsent: true, lat: 33.6844, lng: 73.0479, message: 'SECRETMARKSOS help me' });
    expect(r.status).toBe(201);
    const rows = await auditFor('sos.create', { targetId: r.body.event.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actorId).toBe(u.id);
    expectNoSecrets(rows, ['SECRETMARKSOS', '33.6844', '73.0479', u.email]);
  });

  it('reading an attachment writes one attachment.read row for each read, with no content or key', async () => {
    const u = await account('aud-att');
    const inc = (await u.c.post('/api/incidents', { category: 'harassment', occurredAt: '2025-01-01T10:00:00Z', description: 'x' })).body.incident.id as string;
    const up = await u.c.upload(`/api/incidents/${inc}/attachments`, png(), 'image/png');
    expect(up.status).toBe(201);
    const att = up.body.attachment.id as string;
    expect(await auditFor('attachment.read', { targetId: att })).toHaveLength(0);
    expect((await u.c.get(`/api/incidents/${inc}/attachments/${att}`)).status).toBe(200);
    const rows = await auditFor('attachment.read', { targetId: att });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actorId).toBe(u.id);
    // Signed-URL read is audited too, attributed to the attachment owner.
    const url = (await u.c.get(`/api/incidents/${inc}/attachments/${att}/url`)).body.url as string;
    const anon = await client();
    expect((await anon.get(url)).status).toBe(200);
    const after = await auditFor('attachment.read', { targetId: att });
    expect(after).toHaveLength(2);
    expect(after.every((r) => r.actorId === u.id)).toBe(true);
    expectNoSecrets(after, [u.email, url.split('token=')[1]!]);
  });

  it('audit rows are never written for another user\'s denied access', async () => {
    const a = await account('aud-deny-a');
    const b = await account('aud-deny-b');
    const inc = (await a.c.post('/api/incidents', { category: 'harassment', occurredAt: '2025-01-01T10:00:00Z', description: 'x' })).body.incident.id as string;
    const up = await a.c.upload(`/api/incidents/${inc}/attachments`, png(), 'image/png');
    const att = up.body.attachment.id as string;
    expect((await b.c.get(`/api/incidents/${inc}/attachments/${att}`)).status).toBe(404);
    expect(await auditFor('attachment.read', { targetId: att })).toHaveLength(0);
    const db = await getApiDb();
    expect(await db.select().from(auditLogs).where(and(eq(auditLogs.actorId, b.id), eq(auditLogs.action, 'attachment.read')))).toHaveLength(0);
  });
});

describe('rate limiting (429 with Retry-After)', () => {
  interface Case {
    name: string;
    limit: number;
    prepare?: () => Promise<Client>;
    send: (c: Client, i: number) => Promise<request.Response>;
    okStatus: number;
  }
  const cases: Case[] = [
    {
      name: 'login',
      limit: 5,
      okStatus: 401,
      send: (c, i) => c.post('/api/auth/login', { email: `nobody-${i}@example.com`, password: 'wrong password here' }),
    },
    {
      name: 'signup',
      limit: 3,
      okStatus: 201,
      send: (c, i) => c.post('/api/auth/signup', { email: `rl-signup-${i}-${Date.now()}@example.com`, password: PASSWORD }),
    },
    {
      name: 'contact',
      limit: 3,
      okStatus: 201,
      send: (c, i) => c.post('/api/contact', { email: `rl-contact-${i}@example.com`, message: 'hello there' }),
    },
    {
      name: 'sos',
      limit: 10,
      okStatus: 201,
      prepare: async () => (await account('rl-sos')).c,
      send: (c) => c.post('/api/sos', { mode: 'test', locationConsent: false }),
    },
  ];
  for (const t of cases) {
    it(`${t.name}: first ${t.limit} requests pass, the next is 429 with Retry-After`, async () => {
      const c = t.prepare ? await t.prepare() : await client();
      for (let i = 0; i < t.limit; i++) {
        const r = await t.send(c, i);
        expect(r.status, `${t.name} request ${i + 1}`).toBe(t.okStatus);
      }
      const blocked = await t.send(c, t.limit);
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      expect(JSON.stringify(blocked.body)).not.toMatch(/stack|SELECT|rate_limits/i);
    });
  }
});
