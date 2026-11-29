// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { cycleRecords, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { getCycleSummaryForPrompt } from '../api/_lib/cycle/index.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const KEY = Buffer.alloc(32, 9).toString('base64');
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
type Method = 'post' | 'put' | 'patch' | 'delete';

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
    put: (p: string, b?: unknown) => send('put', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    del: (p: string) => send('delete', p),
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
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
const setConsent = (c: Client, purpose: string, state: 'granted' | 'revoked') =>
  c.put('/api/users/consents', { purpose, state, policyVersion: '2025-01' });

let a: { c: Client; id: string };
let b: { c: Client; id: string };

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = KEY;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
  a = await signedUp('cy-a@example.com');
  b = await signedUp('cy-b@example.com');
}, 90000);
afterAll(() => {
  process.env = originalEnv;
});

describe('cycle records API', () => {
  it('requires a session', async () => {
    expect((await request(app).get('/api/cycle')).status).toBe(401);
    expect((await request(app).get('/api/cycle/estimate')).status).toBe(401);
  });

  it('validates dates with field-specific codes', async () => {
    const future = await a.c.post('/api/cycle', { periodStart: iso(5) });
    expect(future.status).toBe(400);
    expect(future.body.fields).toEqual({ periodStart: 'date_in_future' });
    const reversed = await a.c.post('/api/cycle', { periodStart: iso(-3), periodEnd: iso(-5) });
    expect(reversed.body.fields).toEqual({ periodEnd: 'end_before_start' });
    const bogus = await a.c.post('/api/cycle', { periodStart: '2025-02-30' });
    expect(bogus.body.fields).toEqual({ periodStart: 'invalid_date' });
    expect((await a.c.post('/api/cycle', { periodStart: iso(-3), symptoms: ['not_a_symptom'] })).status).toBe(400);
    expect((await a.c.post('/api/cycle', { periodStart: iso(-3), notes: 'x'.repeat(1001) })).body.fields).toEqual({ notes: 'too_long' });
    expect((await a.c.post('/api/cycle', { periodStart: iso(-3), extra: 1 })).status).toBe(400);
    // today + 1 is allowed
    expect((await a.c.post('/api/cycle', { periodStart: iso(1) })).status).toBe(201);
    await a.c.del('/api/cycle');
  });

  it('creates, reads, edits and deletes a record; symptoms and notes are encrypted at rest', async () => {
    const created = await a.c.post('/api/cycle', {
      periodStart: iso(-10),
      periodEnd: iso(-6),
      symptoms: ['cramps', 'fatigue', 'cramps'],
      flow: 'medium',
      notes: 'secret-note-text',
    });
    expect(created.status).toBe(201);
    const rec = created.body.record;
    expect(rec).toMatchObject({ periodStart: iso(-10), periodEnd: iso(-6), symptoms: ['cramps', 'fatigue'], flow: 'medium', notes: 'secret-note-text' });
    expect(created.body.suggestion.suggest).toBe(false);

    const db = await getApiDb();
    const [raw] = await db.select().from(cycleRecords).where(eq(cycleRecords.id, rec.id));
    expect(Buffer.from(raw!.notesEnc!).toString('utf8')).not.toContain('secret-note-text');
    expect(Buffer.from(raw!.symptomsEnc!).toString('utf8')).not.toContain('cramps');

    expect((await a.c.get(`/api/cycle/${rec.id}`)).body.record.notes).toBe('secret-note-text');
    const patched = await a.c.patch(`/api/cycle/${rec.id}`, { symptoms: ['severe_pain'], notes: null });
    expect(patched.status).toBe(200);
    expect(patched.body.record).toMatchObject({ symptoms: ['severe_pain'], flow: 'medium', notes: null });
    expect(patched.body.suggestion).toMatchObject({ suggest: true, reasons: ['concerning_symptoms'] });
    expect((await a.c.patch(`/api/cycle/${rec.id}`, { periodEnd: iso(-20) })).body.fields).toEqual({ periodEnd: 'end_before_start' });
    expect((await a.c.patch(`/api/cycle/${rec.id}`, {})).status).toBe(400);

    expect((await a.c.del(`/api/cycle/${rec.id}`)).status).toBe(204);
    expect((await a.c.get(`/api/cycle/${rec.id}`)).status).toBe(404);
  });

  it('isolates users: others get 404 and delete-all only removes own records', async () => {
    const mine = (await a.c.post('/api/cycle', { periodStart: iso(-30), notes: 'mine' })).body.record;
    const theirs = (await b.c.post('/api/cycle', { periodStart: iso(-30), notes: 'theirs' })).body.record;
    expect((await b.c.get(`/api/cycle/${mine.id}`)).status).toBe(404);
    expect((await b.c.patch(`/api/cycle/${mine.id}`, { notes: 'x' })).status).toBe(404);
    expect((await b.c.del(`/api/cycle/${mine.id}`)).status).toBe(404);
    expect((await a.c.get(`/api/cycle/${mine.id}`)).status).toBe(200);
    expect((await a.c.get('/api/cycle/not-a-uuid')).status).toBe(404);
    expect((await a.c.get('/api/cycle')).body.records.map((r: { id: string }) => r.id)).toEqual([mine.id]);

    const del = await a.c.del('/api/cycle');
    expect(del.body).toEqual({ ok: true, deleted: 1 });
    expect((await a.c.get('/api/cycle')).body.records).toEqual([]);
    expect((await b.c.get(`/api/cycle/${theirs.id}`)).status).toBe(200);
    await b.c.del('/api/cycle');
  });

  it('estimates only with >= 3 records, as a labelled range', async () => {
    const e0 = await a.c.get('/api/cycle/estimate');
    expect(e0.body.estimate).toMatchObject({ status: 'insufficient_data', recordCount: 0 });
    for (const off of [-84, -56]) await a.c.post('/api/cycle', { periodStart: iso(off) });
    expect((await a.c.get('/api/cycle/estimate')).body.estimate.status).toBe('insufficient_data');
    await a.c.post('/api/cycle', { periodStart: iso(-28) });
    const e = (await a.c.get('/api/cycle/estimate')).body.estimate;
    expect(e).toMatchObject({ status: 'ok', averageCycleLengthDays: 28, lastPeriodStart: iso(-28) });
    expect(e.nextPeriod.estimated).toBe(iso(0));
    expect(e.nextPeriod.earliest <= e.nextPeriod.estimated && e.nextPeriod.estimated <= e.nextPeriod.latest).toBe(true);
    expect(e.label).toBe('Estimate only – not a medical diagnosis');
    expect(e.disclaimer).toMatch(/not a guarantee.*not medical advice/i);
    await a.c.del('/api/cycle');
  });

  it('suggests a professional for gaps over 90 days', async () => {
    await a.c.post('/api/cycle', { periodStart: iso(-200) });
    const r = await a.c.post('/api/cycle', { periodStart: iso(-20) });
    expect(r.body.suggestion).toMatchObject({ suggest: true, reasons: ['long_gap'] });
    expect(r.body.suggestion.message).toMatch(/healthcare professional/i);
    await a.c.del('/api/cycle');
  });
});

describe('cycle data in export, import and deletion', () => {
  it('round-trips through export and import, and goes away with the account', async () => {
    const x = await signedUp('cy-x@example.com');
    const y = await signedUp('cy-y@example.com');
    await x.c.post('/api/cycle', { periodStart: iso(-40), periodEnd: iso(-36), symptoms: ['headache'], flow: 'light', notes: 'export me' });
    const exp = await x.c.get('/api/users/export');
    expect(exp.status).toBe(200);
    expect(exp.body.cycleRecords).toHaveLength(1);
    expect(exp.body.cycleRecords[0]).toMatchObject({ startDate: iso(-40), notes: 'export me' });
    const imp = await y.c.post('/api/users/import', exp.body);
    expect(imp.status).toBe(201);
    const back = (await y.c.get('/api/cycle')).body.records;
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ periodStart: iso(-40), periodEnd: iso(-36), symptoms: ['headache'], flow: 'light', notes: 'export me' });

    const del = await x.c.post('/api/users/delete', { password: PASSWORD });
    expect(del.status).toBe(200);
    const db = await getApiDb();
    expect(await db.select().from(cycleRecords).where(eq(cycleRecords.userId, x.id))).toHaveLength(0);
  });
});

describe('sharing with Girl AI', () => {
  it('returns null unless both consents are granted, and only a minimal summary', async () => {
    const db = await getApiDb();
    const u = await signedUp('cy-share@example.com');
    for (const off of [-84, -56, -28]) await u.c.post('/api/cycle', { periodStart: iso(off), symptoms: ['severe_pain'], notes: 'private note' });

    expect(await getCycleSummaryForPrompt(u.id, db)).toBeNull();
    expect((await setConsent(u.c, 'cycle_sharing_with_ai', 'granted')).status).toBe(200);
    expect(await getCycleSummaryForPrompt(u.id, db)).toBeNull(); // memory consent still missing
    await setConsent(u.c, 'ai_memory', 'granted');
    const summary = await getCycleSummaryForPrompt(u.id, db);
    expect(summary).toMatchObject({ lastPeriodStart: iso(-28), recordCount: 3, averageCycleLengthDays: 28 });
    const text = JSON.stringify(summary);
    expect(text).not.toMatch(/private note|severe_pain|symptom|notes/);
    expect(Object.keys(summary!).sort()).toEqual(['averageCycleLengthDays', 'estimatedNextWindow', 'label', 'lastPeriodStart', 'recordCount']);

    await setConsent(u.c, 'cycle_sharing_with_ai', 'revoked');
    expect(await getCycleSummaryForPrompt(u.id, db)).toBeNull();
    expect(await getCycleSummaryForPrompt(a.id, db)).toBeNull(); // default off
  });

  it('cycle_sharing_with_ai starts as not_set', async () => {
    const u = await signedUp('cy-default@example.com');
    const consents = (await u.c.get('/api/users/consents')).body.consents as { purpose: string; state: string }[];
    expect(consents.find((c) => c.purpose === 'cycle_sharing_with_ai')?.state).toBe('not_set');
  });
});
