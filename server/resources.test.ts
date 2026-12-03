// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { auditLogs, resources, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { seedResources } from '../api/_lib/resources/seed.js';
import { PAKISTAN_SERVICES } from '../src/data/pakistanServices.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
  const send = async (method: 'post' | 'patch' | 'delete', path: string, body?: unknown) =>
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
    del: (p: string) => send('delete', p),
    get: async (p: string) => absorb(await request(app).get(p).set('X-Forwarded-For', ip).set('Cookie', cookie())),
  };
}

async function account(email: string, role: 'user' | 'admin' | 'support') {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  const db = await getApiDb();
  await db.update(users).set({ role }).where(eq(users.email, email));
  const [u] = await db.select().from(users).where(eq(users.email, email));
  return { c, id: u!.id };
}

const ENTRY = { category: 'hospital', name: 'Test Clinic', contact: '555-0100', region: 'Testland' };

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);
afterAll(() => {
  process.env = originalEnv;
});

describe('resources API', () => {
  it('rejects anonymous and non-admin writes', async () => {
    const anon = await client();
    expect((await anon.post('/api/resources', ENTRY)).status).toBe(401);
    const user = await account('plain@example.com', 'user');
    expect((await user.c.post('/api/resources', ENTRY)).status).toBe(403);
    const support = await account('support@example.com', 'support');
    expect((await support.c.post('/api/resources', ENTRY)).status).toBe(403);
    const admin = await account('adm0@example.com', 'admin');
    const created = await admin.c.post('/api/resources', ENTRY);
    const id = created.body.resource.id;
    expect((await anon.patch(`/api/resources/${id}`, { name: 'x' })).status).toBe(401);
    expect((await user.c.patch(`/api/resources/${id}`, { name: 'x' })).status).toBe(403);
    expect((await user.c.del(`/api/resources/${id}`)).status).toBe(403);
    expect((await user.c.post(`/api/resources/${id}/verify`, { source: 'src' })).status).toBe(403);
    expect((await anon.post(`/api/resources/${id}/verify`, { source: 'src' })).status).toBe(401);
  });

  it('rejects admin writes without CSRF', async () => {
    const admin = await account('adm1@example.com', 'admin');
    const res = await request(app).post('/api/resources').set('Origin', ORIGIN).send(ENTRY);
    expect(res.status).toBe(403);
    expect(admin.id).toBeTruthy();
  });

  it('lets an admin create, read publicly, filter, update and delete', async () => {
    const admin = await account('adm2@example.com', 'admin');
    const created = await admin.c.post('/api/resources', { ...ENTRY, name: 'Crud Clinic', region: 'CrudLand' });
    expect(created.status).toBe(201);
    const id = created.body.resource.id as string;
    expect(created.body.resource.verificationStatus).toBe('unverified');

    const list = await request(app).get('/api/resources').query({ region: 'CrudLand', category: 'hospital' });
    expect(list.status).toBe(200);
    expect(list.body.resources.map((r: { id: string }) => r.id)).toEqual([id]);
    expect(list.body.resources[0]).toMatchObject({ verificationStatus: 'unverified', source: null, lastVerifiedAt: null });
    const byCountry = await request(app).get('/api/resources').query({ country: 'CrudLand' });
    expect(byCountry.body.resources).toHaveLength(1);
    expect((await request(app).get('/api/resources').query({ bogus: '1' })).status).toBe(400);
    expect((await request(app).get(`/api/resources/${id}`)).body.resource.name).toBe('Crud Clinic');
    expect((await request(app).get('/api/resources/not-a-uuid')).status).toBe(404);

    expect((await admin.c.post('/api/resources', { ...ENTRY, name: '' })).status).toBe(400);
    expect((await admin.c.post('/api/resources', { ...ENTRY, lastVerifiedAt: new Date().toISOString() })).status).toBe(400);
    expect((await admin.c.patch(`/api/resources/${id}`, { contact: '555-0199' })).body.resource.contact).toBe('555-0199');
    expect((await admin.c.del(`/api/resources/${id}`)).status).toBe(200);
    expect((await request(app).get(`/api/resources/${id}`)).status).toBe(404);
  });

  it('requires a source to verify, audits it, and an edit resets verification', async () => {
    const admin = await account('adm3@example.com', 'admin');
    const id = (await admin.c.post('/api/resources', { ...ENTRY, name: 'Verify Clinic' })).body.resource.id as string;
    expect((await admin.c.post(`/api/resources/${id}/verify`, {})).status).toBe(400);
    expect((await admin.c.post(`/api/resources/${id}/verify`, { source: '' })).status).toBe(400);

    const ok = await admin.c.post(`/api/resources/${id}/verify`, { source: 'Official ministry website' });
    expect(ok.status).toBe(200);
    expect(ok.body.resource).toMatchObject({
      verificationStatus: 'verified',
      source: 'Official ministry website',
      verifiedBy: admin.id,
    });
    expect(ok.body.resource.lastVerifiedAt).toBeTruthy();
    const db = await getApiDb();
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.actorId, admin.id));
    expect(logs.some((l) => l.action === 'resource.verify' && l.targetId === id)).toBe(true);

    const edited = await admin.c.patch(`/api/resources/${id}`, { contact: '555-0123' });
    expect(edited.body.resource).toMatchObject({ verificationStatus: 'unverified', lastVerifiedAt: null, verifiedBy: null });
  });

  it('seeds idempotently, applying source-backed verification only to the four verified seed entries', async () => {
    const db = await getApiDb();
    await db.delete(resources);
    expect(await seedResources(db)).toBe(PAKISTAN_SERVICES.length);
    expect(await seedResources(db)).toBe(0);
    const rows = await db.select().from(resources);
    expect(rows).toHaveLength(PAKISTAN_SERVICES.length);
    const verified = rows.filter((r) => r.lastVerifiedAt !== null);
    expect(verified.map((r) => r.contact).sort()).toEqual(['1043', '1122', '115', '15']);
    expect(verified.every((r) => r.source?.startsWith('https://') && r.verifiedBy === 'seed verification by maintainer')).toBe(true);
    const fire = rows.find((r) => r.contact === '16')!;
    expect(fire.source === null && fire.lastVerifiedAt === null && fire.verifiedBy === null).toBe(true);
  });
  it('re-seed upgrades never-verified rows but keeps admin verification', async () => {
    const db = await getApiDb();
    await db.delete(resources);
    await seedResources(db);
    const when = new Date('2030-01-01T00:00:00Z');
    // simulate old unverified rows for 15 and 1122, and an admin-verified 115
    await db.update(resources).set({ source: null, lastVerifiedAt: null, verifiedBy: null }).where(eq(resources.contact, '15'));
    await db.update(resources).set({ source: null, lastVerifiedAt: null, verifiedBy: null }).where(eq(resources.contact, '1122'));
    await db.update(resources).set({ source: 'https://admin.example', lastVerifiedAt: when, verifiedBy: 'admin-1' }).where(eq(resources.contact, '115'));
    expect(await seedResources(db)).toBe(0);
    const rows = await db.select().from(resources);
    const by = (c: string) => rows.find((r) => r.contact === c)!;
    expect(by('15').verifiedBy).toBe('seed verification by maintainer');
    expect(by('1122').lastVerifiedAt).not.toBeNull();
    expect(by('115')).toMatchObject({ source: 'https://admin.example', verifiedBy: 'admin-1' });
    expect(by('115').lastVerifiedAt?.getTime()).toBe(when.getTime());
  });
});
