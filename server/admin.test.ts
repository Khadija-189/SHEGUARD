// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { auditLogs, emergencyEvents, sessions, supportTickets, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { grantAdmin } from '../api/_lib/admin/grant.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.8.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
  const send = async (method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: unknown) =>
    absorb(
      await request(app)
        [method](path)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  return {
    post: (p: string, b?: unknown) => send('post', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    put: (p: string, b?: unknown) => send('put', p, b),
    del: (p: string) => send('delete', p),
    get: async (p: string) => absorb(await request(app).get(p).set('X-Forwarded-For', ip).set('Cookie', cookie())),
  };
}
type Client = Awaited<ReturnType<typeof client>>;

async function account(email: string, role: 'user' | 'admin' | 'support') {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  const db = await getApiDb();
  await db.update(users).set({ role }).where(eq(users.email, email));
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id, email };
}

const UID = '00000000-0000-4000-8000-000000000001';
const adminRoutes: Array<['get' | 'post' | 'patch' | 'put' | 'del', string, unknown?]> = [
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
  ['get', `/api/admin/plans/assignments/${UID}`],
  ['put', `/api/admin/plans/assignments/${UID}`, { plan: 'Free' }],
  ['get', '/api/admin/analytics'],
  ['get', '/api/admin/health'],
];
const ticketRoutes: typeof adminRoutes = [
  ['get', '/api/admin/tickets'],
  ['patch', `/api/admin/tickets/${UID}`, { status: 'closed' }],
];

async function call(c: Client, [m, p, b]: (typeof adminRoutes)[number]) {
  return m === 'get' ? c.get(p) : m === 'del' ? c.del(p) : c[m](p, b);
}
async function auditCount(action: string, targetId?: string) {
  const db = await getApiDb();
  const rows = await db.select().from(auditLogs).where(eq(auditLogs.action, action));
  return targetId ? rows.filter((r) => r.targetId === targetId).length : rows.length;
}

let admin: Awaited<ReturnType<typeof account>>;

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
  admin = await account('boss@example.com', 'admin');
}, 90000);
afterAll(() => {
  process.env = originalEnv;
});

describe('admin API access control', () => {
  it('returns 401 for anonymous and 403 for user/support on every admin route', async () => {
    const anon = await client();
    const user = await account('plain@example.com', 'user');
    const support = await account('sup@example.com', 'support');
    for (const r of adminRoutes) {
      expect((await call(anon, r)).status, `anon ${r[0]} ${r[1]}`).toBe(401);
      expect((await call(user.c, r)).status, `user ${r[0]} ${r[1]}`).toBe(403);
      expect((await call(support.c, r)).status, `support ${r[0]} ${r[1]}`).toBe(403);
    }
    for (const r of ticketRoutes) {
      expect((await call(anon, r)).status).toBe(401);
      expect((await call(user.c, r)).status).toBe(403);
    }
  });

  it('lets support (and admin) use ticket routes, and writes require CSRF', async () => {
    const support = await account('sup2@example.com', 'support');
    const db = await getApiDb();
    const [t] = await db.insert(supportTickets).values({ subject: 'Help', body: 'Question' }).returning();
    expect((await support.c.get('/api/admin/tickets')).status).toBe(200);
    const upd = await support.c.patch(`/api/admin/tickets/${t!.id}`, { status: 'resolved' });
    expect(upd.status).toBe(200);
    expect(upd.body.ticket.status).toBe('resolved');
    expect((await support.c.patch(`/api/admin/tickets/${t!.id}`, { status: 'bogus' })).status).toBe(400);
    expect(await auditCount('admin.ticket.update', t!.id)).toBe(1);
    const noCsrf = await request(app).patch(`/api/admin/tickets/${t!.id}`).set('Origin', ORIGIN).send({ status: 'open' });
    expect(noCsrf.status).toBe(403);
  });
});

describe('admin users', () => {
  it('lists with email-prefix search and never exposes secrets', async () => {
    await account('alice.one@example.com', 'user');
    await account('alice.two@example.com', 'user');
    const res = await admin.c.get('/api/admin/users?q=Alice.&limit=1');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.users).toHaveLength(1);
    expect(Object.keys(res.body.users[0]).sort()).toEqual(['createdAt', 'email', 'emailVerified', 'id', 'role', 'status']);
    expect(JSON.stringify(res.body)).not.toMatch(/argon|password|token/i);
    expect((await admin.c.get('/api/admin/users?q=%25')).body.total).toBe(0);
    expect((await admin.c.get('/api/admin/users?limit=0')).status).toBe(400);
  });

  it('suspend revokes all sessions; reactivate restores login; both audited', async () => {
    const victim = await account('victim@example.com', 'user');
    expect((await victim.c.get('/api/auth/me')).status).toBe(200);
    const res = await admin.c.post(`/api/admin/users/${victim.id}/suspend`);
    expect(res.status).toBe(200);
    expect(res.body.user.status).toBe('suspended');
    const db = await getApiDb();
    expect(await db.select().from(sessions).where(eq(sessions.userId, victim.id))).toHaveLength(0);
    expect((await victim.c.get('/api/auth/me')).status).toBe(401);
    expect(await auditCount('admin.user.suspend', victim.id)).toBe(1);
    const re = await admin.c.post(`/api/admin/users/${victim.id}/reactivate`);
    expect(re.body.user.status).toBe('active');
    expect(await auditCount('admin.user.reactivate', victim.id)).toBe(1);
    expect((await admin.c.post('/api/admin/users/not-a-uuid/suspend')).status).toBe(404);
  });

  it('changes roles, audits without PII, and blocks self-demotion and self-suspension', async () => {
    const u = await account('promote@example.com', 'user');
    const res = await admin.c.patch(`/api/admin/users/${u.id}/role`, { role: 'support' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('support');
    expect((await admin.c.patch(`/api/admin/users/${u.id}/role`, { role: 'root' })).status).toBe(400);
    const db = await getApiDb();
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, 'admin.user.role_change'));
    expect(JSON.stringify(logs)).not.toContain('promote@example.com');

    expect((await admin.c.patch(`/api/admin/users/${admin.id}/role`, { role: 'user' })).status).toBe(409);
    expect((await admin.c.post(`/api/admin/users/${admin.id}/suspend`)).status).toBe(409);
    const [me] = await db.select().from(users).where(eq(users.id, admin.id));
    expect(me!.role).toBe('admin');
    expect(me!.suspendedAt).toBeNull();
  });

  it('protects the last remaining admin', async () => {
    const second = await account('second.admin@example.com', 'admin');
    // Two admins: the second may be demoted by the first, leaving one.
    expect((await admin.c.patch(`/api/admin/users/${second.id}/role`, { role: 'user' })).status).toBe(200);
    // The last admin cannot remove themselves.
    expect((await admin.c.patch(`/api/admin/users/${admin.id}/role`, { role: 'support' })).status).toBe(409);
    expect((await admin.c.post(`/api/admin/users/${admin.id}/suspend`)).status).toBe(409);
    const db = await getApiDb();
    const admins = await db.select().from(users).where(eq(users.role, 'admin'));
    expect(admins.map((a) => a.id)).toEqual([admin.id]);
  });
});

describe('admin flags, plans, resources', () => {
  it('creates, updates and deletes a feature flag with audit entries', async () => {
    const created = await admin.c.put('/api/admin/flags/new_ui', { enabled: false, description: 'New UI' });
    expect(created.status).toBe(201);
    const updated = await admin.c.put('/api/admin/flags/new_ui', { enabled: true });
    expect(updated.status).toBe(200);
    expect(updated.body.flag).toEqual({ key: 'new_ui', enabled: true, description: 'New UI' });
    expect((await admin.c.get('/api/admin/flags')).body.flags).toHaveLength(1);
    expect((await admin.c.put('/api/admin/flags/Bad Key', { enabled: true })).status).toBe(400);
    expect((await admin.c.del('/api/admin/flags/new_ui')).status).toBe(200);
    expect((await admin.c.del('/api/admin/flags/new_ui')).status).toBe(404);
    expect(await auditCount('admin.flag.create', 'new_ui')).toBe(1);
    expect(await auditCount('admin.flag.update', 'new_ui')).toBe(1);
    expect(await auditCount('admin.flag.delete', 'new_ui')).toBe(1);
  });

  it('defines the three plans and never activates billing', async () => {
    const list = await admin.c.get('/api/admin/plans');
    expect(list.body.billing).toBe('not_configured');
    expect(list.body.plans.map((p: { name: string }) => p.name)).toEqual(['Free', 'Premium', 'Organization']);
    for (const p of list.body.plans) expect(p.billing).toBe('not_configured');

    const u = await account('planuser@example.com', 'user');
    expect((await admin.c.get(`/api/admin/plans/assignments/${u.id}`)).body.assignment.plan).toBe('Free');
    const res = await admin.c.put(`/api/admin/plans/assignments/${u.id}`, { plan: 'Premium' });
    expect(res.status).toBe(200);
    expect(res.body.assignment).toEqual({ userId: u.id, plan: 'Premium', billing: 'not_configured', paymentStatus: 'none' });
    expect((await admin.c.get(`/api/admin/plans/assignments/${u.id}`)).body.assignment.plan).toBe('Premium');
    expect((await admin.c.put(`/api/admin/plans/assignments/${u.id}`, { plan: 'Gold' })).status).toBe(400);
    expect((await admin.c.patch('/api/admin/plans/Free', { maxContacts: 7 })).body.plan.maxContacts).toBe(7);
    expect(await auditCount('admin.plan.assign', u.id)).toBe(1);
  });

  it('lists resources with unverified counts', async () => {
    const created = await admin.c.post('/api/resources', { category: 'hospital', name: 'Clinic', contact: '555', region: 'Testland' });
    expect(created.status).toBe(201);
    const res = await admin.c.get('/api/admin/resources');
    expect(res.body.counts).toEqual({ total: 1, verified: 0, unverified: 1 });
  });
});

describe('admin analytics, health and bootstrap', () => {
  it('returns aggregate counts only and honours analytics consent', async () => {
    const consenting = await account('consent@example.com', 'user');
    const other = await account('noconsent@example.com', 'user');
    expect(
      (await consenting.c.put('/api/users/consents', { purpose: 'analytics', state: 'granted', policyVersion: '1' })).status,
    ).toBe(200);
    const db = await getApiDb();
    await db.insert(emergencyEvents).values([
      { userId: consenting.id, mode: 'test' },
      { userId: consenting.id, mode: 'test' },
      { userId: other.id, mode: 'real' },
    ]);
    const res = await admin.c.get('/api/admin/analytics?days=7');
    expect(res.status).toBe(200);
    expect(res.body.behaviour.consentedUsers).toBe(1);
    expect(res.body.behaviour.sosEventsByMode).toEqual({ real: 0, test: 2 });
    expect(res.body.users.total).toBeGreaterThan(5);
    expect(res.body.signupsPerDay.length).toBeGreaterThan(0);
    const json = JSON.stringify(res.body);
    expect(json).not.toMatch(/@example\.com/);
    expect(json).not.toContain(consenting.id);
    expect(json).not.toMatch(/"(lat|lng|email|userId|message\w*)"/);
    expect((await admin.c.get('/api/admin/analytics?days=500')).status).toBe(400);
  });

  it('health reports services, database reachability and the last cron run', async () => {
    const res = await admin.c.get('/api/admin/health');
    expect(res.status).toBe(200);
    expect(res.body.databaseReachability).toBe('reachable');
    expect(res.body.services.database).toBe('configured');
    expect(res.body).toHaveProperty('lastCheckInRun', null);
    expect(res.body.version).toBeTruthy();
  });

  it('admin:grant promotes an existing user and audits it', async () => {
    const u = await account('bootstrap@example.com', 'user');
    const db = await getApiDb();
    expect(await grantAdmin(db, 'nobody@example.com')).toBe('not_found');
    expect(await grantAdmin(db, 'nope')).toBe('invalid_email');
    expect(await grantAdmin(db, 'Bootstrap@Example.com')).toBe('granted');
    expect(await grantAdmin(db, 'bootstrap@example.com')).toBe('already_admin');
    const [row] = await db.select().from(users).where(eq(users.id, u.id));
    expect(row!.role).toBe('admin');
    expect(await auditCount('admin.grant_cli', u.id)).toBe(1);
  });
});
