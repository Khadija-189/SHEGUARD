// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import fc from 'fast-check';
import { eq } from 'drizzle-orm';
import {
  aiMemory,
  checkIns,
  consentRecords,
  conversations,
  cycleRecords,
  emergencyEvents,
  incidents,
  journeyContacts,
  journeys,
  messages,
  trustedContacts,
  users,
} from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { encryptField } from '../api/_lib/crypto.js';
import { fieldAad } from '../api/_lib/users/fieldAad.js';
import { parseExportFile } from '../src/shared/exportFormat.js';
import { createApp } from './index.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const KEY = Buffer.alloc(32, 9).toString('base64');
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
let emailCounter = 0;
const nextIp = () => `10.8.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
  const post = async (path: string, body: unknown, opts: { csrf?: boolean; raw?: boolean } = {}) => {
    let r = request(app).post(path).set('X-Forwarded-For', ip).set('Origin', ORIGIN).set('Cookie', cookie());
    if (opts.csrf !== false) r = r.set('x-csrf-token', jar.get('sg_csrf') ?? '');
    if (opts.raw) r = r.set('Content-Type', 'application/json');
    return absorb(await r.send(body as object));
  };
  const get = async (path: string) => absorb(await request(app).get(path).set('X-Forwarded-For', ip).set('Cookie', cookie()));
  return { post, get };
}

type Client = Awaited<ReturnType<typeof client>>;

async function signedUp(): Promise<{ c: Client; id: string }> {
  const email = `rt${emailCounter++}@example.com`;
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

// --- generators -------------------------------------------------------------------------------

const arbWord = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ,.!?'-]{0,30}[A-Za-z]$/);
const arbIso = fc.date({ min: new Date('2001-01-01T00:00:00Z'), max: new Date('2090-01-01T00:00:00Z'), noInvalidDate: true });
const arbPhone = fc.stringMatching(/^\+?[1-9][0-9]{7,13}$/);
const arbEmail = fc.stringMatching(/^[a-z]{3,8}@[a-z]{3,8}\.com$/);
const pick = fc.array(fc.nat(3), { maxLength: 3 });

const arbSeed = fc.record({
  contacts: fc.array(
    fc.record({
      name: arbWord,
      phone: arbPhone,
      email: fc.option(arbEmail, { nil: null }),
      notifySos: fc.boolean(),
      notifyJourney: fc.boolean(),
      notifyCheckin: fc.boolean(),
      disabled: fc.boolean(),
    }),
    { maxLength: 4 },
  ),
  primary: fc.option(fc.nat(3), { nil: null }),
  events: fc.array(
    fc.record({
      mode: fc.constantFrom('real', 'test'),
      consent: fc.boolean(),
      lat: fc.double({ min: -90, max: 90, noNaN: true }),
      lng: fc.double({ min: -180, max: 180, noNaN: true }),
      message: fc.option(arbWord, { nil: null }),
      contacts: pick,
      status: fc.constantFrom('active', 'cancelled'),
      prepared: fc.boolean(),
      createdAt: arbIso,
    }),
    { maxLength: 3 },
  ),
  journeys: fc.array(
    fc.record({
      start: arbWord,
      dest: arbWord,
      eta: arbIso,
      status: fc.constantFrom('completed', 'cancelled'),
      share: fc.boolean(),
      interval: fc.option(fc.integer({ min: 5, max: 240 }), { nil: null }),
      deadline: fc.option(arbIso, { nil: null }),
      arrivedAt: fc.option(arbIso, { nil: null }),
      createdAt: arbIso,
      contacts: pick,
      checks: fc.array(fc.record({ due: arbIso, confirmed: fc.option(arbIso, { nil: null }), status: fc.constantFrom('confirmed', 'missed') }), { maxLength: 3 }),
    }),
    { maxLength: 3 },
  ),
  incidents: fc.array(
    fc.record({
      category: fc.constantFrom('harassment', 'stalking', 'assault', 'online_abuse', 'theft', 'other'),
      occurredAt: arbIso,
      description: arbWord,
      notes: fc.option(arbWord, { nil: null }),
    }),
    { maxLength: 3 },
  ),
  cycles: fc.array(
    fc.record({
      start: arbIso,
      length: fc.option(fc.nat(10), { nil: null }),
      symptoms: fc.option(arbWord, { nil: null }),
      notes: fc.option(arbWord, { nil: null }),
    }),
    { maxLength: 3 },
  ),
  memory: fc.array(fc.record({ content: arbWord, approved: fc.option(arbIso, { nil: null }), createdAt: arbIso }), { maxLength: 3 }),
  convs: fc.array(
    fc.record({
      title: fc.option(arbWord, { nil: '' }),
      createdAt: arbIso,
      msgs: fc.array(
        fc.record({ role: fc.constantFrom('user', 'assistant'), content: arbWord, source: fc.constantFrom('llm', 'local_demo'), createdAt: arbIso }),
        { maxLength: 3 },
      ),
    }),
    { maxLength: 2 },
  ),
  consents: fc.array(
    fc.record({
      purpose: fc.constantFrom('location_sharing', 'ai_memory', 'journey_sharing', 'analytics', 'image_analysis'),
      state: fc.constantFrom('granted', 'revoked'),
    }),
    { maxLength: 4 },
  ),
});
type Seed = fc.Arbitrary<unknown> extends never ? never : (typeof arbSeed) extends fc.Arbitrary<infer T> ? T : never;

const day = (d: Date) => d.toISOString().slice(0, 10);

async function seedAccount(userId: string, s: Seed): Promise<void> {
  const db = await getApiDb();
  const ids: string[] = [];
  for (const [i, c] of s.contacts.entries()) {
    const [row] = await db
      .insert(trustedContacts)
      .values({ userId, ...c, isPrimary: s.primary === i, verificationState: 'verified' })
      .returning({ id: trustedContacts.id });
    ids.push(row!.id);
  }
  const own = (idx: number[]) => [...new Set(idx.map((i) => ids[i]).filter((x): x is string => !!x))];
  for (const e of s.events) {
    await db.insert(emergencyEvents).values({
      userId,
      mode: e.mode,
      locationConsent: e.consent,
      lat: e.consent ? e.lat : null,
      lng: e.consent ? e.lng : null,
      messageEnc: e.message ? encryptField(e.message, fieldAad.emergencyMessage(userId)) : null,
      contactIds: own(e.contacts),
      status: e.status,
      deliveryStatus: e.mode === 'real' && e.prepared ? 'prepared' : 'not_attempted',
      createdAt: e.createdAt,
    });
  }
  for (const j of s.journeys) {
    const [row] = await db
      .insert(journeys)
      .values({
        userId,
        startText: j.start,
        destinationText: j.dest,
        eta: j.eta,
        status: j.status,
        shareConsent: j.share,
        checkInIntervalMinutes: j.interval,
        missedCheckinDeadline: j.deadline,
        arrivedAt: j.arrivedAt,
        createdAt: j.createdAt,
      })
      .returning({ id: journeys.id });
    for (const contactId of own(j.contacts)) await db.insert(journeyContacts).values({ journeyId: row!.id, contactId });
    for (const k of j.checks) {
      await db.insert(checkIns).values({ journeyId: row!.id, dueAt: k.due, confirmedAt: k.confirmed, status: k.status });
    }
  }
  for (const i of s.incidents) {
    await db.insert(incidents).values({
      userId,
      category: i.category,
      occurredAt: i.occurredAt,
      descriptionEnc: encryptField(i.description, fieldAad.incidentDescription(userId)),
      notesEnc: i.notes ? encryptField(i.notes, fieldAad.incidentNotes(userId)) : null,
    });
  }
  for (const c of s.cycles) {
    const end = c.length === null ? null : new Date(c.start.getTime() + c.length * 86400000);
    await db.insert(cycleRecords).values({
      userId,
      startDate: day(c.start),
      endDate: end ? day(end) : null,
      symptomsEnc: c.symptoms ? encryptField(c.symptoms, fieldAad.cycleSymptoms(userId)) : null,
      notesEnc: c.notes ? encryptField(c.notes, fieldAad.cycleNotes(userId)) : null,
    });
  }
  for (const m of s.memory) {
    await db.insert(aiMemory).values({ userId, contentEnc: encryptField(m.content, fieldAad.memoryContent(userId)), approvedAt: m.approved, createdAt: m.createdAt });
  }
  for (const c of s.convs) {
    const [row] = await db.insert(conversations).values({ userId, title: c.title, createdAt: c.createdAt }).returning({ id: conversations.id });
    for (const m of c.msgs) {
      await db.insert(messages).values({
        conversationId: row!.id,
        role: m.role,
        contentEnc: encryptField(m.content, fieldAad.messageContent(userId)),
        source: m.source,
        createdAt: m.createdAt,
      });
    }
  }
  for (const [i, c] of s.consents.entries()) {
    await db.insert(consentRecords).values({ userId, purpose: c.purpose, state: c.state, policyVersion: '2025-01', createdAt: new Date(Date.UTC(2024, 0, 1, 0, 0, i)) });
  }
}

type Json = Record<string, any>;
const byJson = (a: unknown, b: unknown) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);

/**
 * Projection used to compare two exports. Explicitly ignored: every id and owner/foreign-key id (the import
 * generates new ones), contact `createdAt` (set at import time), contact `verificationState` (import resets it
 * to "unverified"), consent `state` (import always records consent as revoked), plus `exportedAt` and the account block.
 */
function comparable(body: Json) {
  const contactKey = new Map<string, string>(body.trustedContacts.map((c: Json) => [c.id, `${c.name}|${c.phone}`]));
  const keys = (ids: string[]) => ids.map((i) => contactKey.get(i) ?? '?').sort();
  const convTitle = new Map<string, string>(body.conversations.map((c: Json) => [c.id, `${c.title}|${c.createdAt}`]));
  const tripKey = new Map<string, string>(body.journeys.map((j: Json) => [j.id, `${j.startText}|${j.destinationText}|${j.eta}`]));
  return {
    trustedContacts: body.trustedContacts
      .map(({ name, phone, email, isPrimary, notifySos, notifyJourney, notifyCheckin, disabled }: Json) => ({ name, phone, email, isPrimary, notifySos, notifyJourney, notifyCheckin, disabled }))
      .sort(byJson),
    emergencyEvents: body.emergencyEvents
      .map((e: Json) => ({ mode: e.mode, locationConsent: e.locationConsent, lat: e.lat, lng: e.lng, message: e.message, status: e.status, deliveryStatus: e.deliveryStatus, createdAt: e.createdAt, contacts: keys(e.contactIds) }))
      .sort(byJson),
    journeys: body.journeys
      .map((j: Json) => ({
        startText: j.startText, destinationText: j.destinationText, eta: j.eta, status: j.status, shareConsent: j.shareConsent,
        checkInIntervalMinutes: j.checkInIntervalMinutes, missedCheckinDeadline: j.missedCheckinDeadline, arrivedAt: j.arrivedAt, createdAt: j.createdAt,
      }))
      .sort(byJson),
    journeyContacts: body.journeyContacts.map((l: Json) => ({ journey: tripKey.get(l.journeyId), contact: contactKey.get(l.contactId) })).sort(byJson),
    checkIns: body.checkIns.map((c: Json) => ({ journey: tripKey.get(c.journeyId), dueAt: c.dueAt, confirmedAt: c.confirmedAt, status: c.status })).sort(byJson),
    incidents: body.incidents.map((i: Json) => ({ category: i.category, occurredAt: i.occurredAt, description: i.description, notes: i.notes })).sort(byJson),
    cycleRecords: body.cycleRecords.map((c: Json) => ({ startDate: c.startDate, endDate: c.endDate, symptoms: c.symptoms, notes: c.notes })).sort(byJson),
    aiMemory: body.aiMemory.map((m: Json) => ({ content: m.content, approvedAt: m.approvedAt, createdAt: m.createdAt })).sort(byJson),
    conversations: body.conversations.map((c: Json) => ({ title: c.title, createdAt: c.createdAt })).sort(byJson),
    messages: body.messages.map((m: Json) => ({ conversation: convTitle.get(m.conversationId), role: m.role, content: m.content, source: m.source, createdAt: m.createdAt })).sort(byJson),
    consentRecords: body.consentRecords.map((c: Json) => ({ purpose: c.purpose, state: 'revoked', policyVersion: c.policyVersion, createdAt: c.createdAt })).sort(byJson),
  };
}

async function rowCounts(userId: string) {
  const db = await getApiDb();
  const n = async (t: any, col: any) => (await db.select().from(t).where(eq(col, userId))).length;
  return [
    await n(trustedContacts, trustedContacts.userId),
    await n(emergencyEvents, emergencyEvents.userId),
    await n(journeys, journeys.userId),
    await n(incidents, incidents.userId),
    await n(cycleRecords, cycleRecords.userId),
    await n(aiMemory, aiMemory.userId),
    await n(conversations, conversations.userId),
    await n(consentRecords, consentRecords.userId),
  ];
}

// --- tests ------------------------------------------------------------------------------------

describe('Property 8: export then import round-trips a user\'s data', () => {
  it('export -> import into a fresh account -> export is equivalent (ids and listed timestamps aside)', async () => {
    await fc.assert(
      fc.asyncProperty(arbSeed, async (seed) => {
        const a = await signedUp();
        await seedAccount(a.id, seed);
        const first = await a.c.get('/api/users/export');
        expect(first.status).toBe(200);
        expect(first.body.format).toBe('sheguard-export');
        expect(first.body.source).toBe('server');

        const b = await signedUp();
        const imp = await b.c.post('/api/users/import', first.body);
        expect(imp.status).toBe(201);
        const second = await b.c.get('/api/users/export');
        expect(comparable(second.body)).toEqual(comparable(first.body));
        // The new account got new ids, never the exporter's.
        const oldIds = new Set<string>([...first.body.trustedContacts, ...first.body.journeys, ...first.body.incidents].map((r: Json) => r.id));
        for (const r of [...second.body.trustedContacts, ...second.body.journeys, ...second.body.incidents]) expect(oldIds.has(r.id)).toBe(false);
      }),
      { numRuns: 15 },
    );
  }, 240000);
});

describe('POST /api/users/import', () => {
  const minimal = (extra: Json = {}) => ({
    format: 'sheguard-export',
    formatVersion: 1,
    source: 'server',
    exportedAt: '2025-01-01T00:00:00.000Z',
    ...extra,
  });
  const contact = { id: 'c1', name: 'Amina Ali', phone: '+15550123' };

  it('requires a session, CSRF and a valid body', async () => {
    expect((await request(app).post('/api/users/import').set('Origin', ORIGIN).send(minimal())).status).toBe(403);
    const anon = await client();
    expect((await anon.post('/api/users/import', minimal())).status).toBe(401);
    const a = await signedUp();
    expect((await a.c.post('/api/users/import', minimal(), { csrf: false })).status).toBe(403);
  });

  it('rejects foreign, wrong-version and malformed files without changing anything', async () => {
    const a = await signedUp();
    const bad: Json[] = [
      { hello: 'world' },
      { format: 'other-app-export', formatVersion: 1, trustedContacts: [contact] },
      minimal({ formatVersion: 2 }),
      minimal({ trustedContacts: [{ ...contact, phone: 'not-a-phone' }] }),
      minimal({ trustedContacts: [contact, contact] }),
      minimal({ trustedContacts: [{ ...contact, isPrimary: true }, { id: 'c2', name: 'B', phone: '+15550124', isPrimary: true }] }),
      minimal({ checkIns: [{ id: 'k', journeyId: 'missing', dueAt: '2025-01-01T00:00:00Z', status: 'missed' }] }),
      minimal({ incidents: [{ id: 'i', category: 'nonsense', occurredAt: '2025-01-01T00:00:00Z', description: 'x' }] }),
    ];
    for (const body of bad) {
      const res = await a.c.post('/api/users/import', body);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_export_file');
    }
    expect((await rowCounts(a.id)).every((n) => n === 0)).toBe(true);
  });

  it('rejects any JSON that is not a SHEGUARD export (property over arbitrary JSON)', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        expect(parseExportFile(v).ok).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  it('rejects a device export with unsupported_source', async () => {
    const a = await signedUp();
    const res = await a.c.post('/api/users/import', minimal({ source: 'local', local: { contacts: [] } }));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('unsupported_source');
  });

  it('answers 409 account_not_empty and leaves the account unchanged', async () => {
    const a = await signedUp();
    const db = await getApiDb();
    await db.insert(trustedContacts).values({ userId: a.id, name: 'Existing', phone: '+15550999' });
    const res = await a.c.post('/api/users/import', minimal({ trustedContacts: [contact] }));
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('account_not_empty');
    const rows = await db.select().from(trustedContacts).where(eq(trustedContacts.userId, a.id));
    expect(rows.map((r) => r.name)).toEqual(['Existing']);
  });

  it('imports once, then a second import is refused', async () => {
    const a = await signedUp();
    const file = minimal({ trustedContacts: [contact] });
    expect((await a.c.post('/api/users/import', file)).status).toBe(201);
    expect((await a.c.post('/api/users/import', file)).status).toBe(409);
  });

  it('never trusts ids or owner fields from the file', async () => {
    const victim = await signedUp();
    const db = await getApiDb();
    const [v] = await db.insert(trustedContacts).values({ userId: victim.id, name: 'Victim Contact', phone: '+15550777' }).returning();
    const a = await signedUp();
    const file = minimal({
      trustedContacts: [{ ...contact, id: v!.id, userId: victim.id, verificationState: 'verified', createdAt: '2001-01-01T00:00:00Z' }],
      emergencyEvents: [{ id: 'e1', userId: victim.id, mode: 'real', contactIds: [v!.id, 'c1'], deliveryStatus: 'delivered' }],
    });
    const res = await a.c.post('/api/users/import', file);
    expect(res.status).toBe(201);
    const mine = await db.select().from(trustedContacts).where(eq(trustedContacts.userId, a.id));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.id).not.toBe(v!.id);
    expect(mine[0]!.verificationState).toBe('unverified');
    const theirs = await db.select().from(trustedContacts).where(eq(trustedContacts.userId, victim.id));
    expect(theirs.map((r) => r.id)).toEqual([v!.id]);
    const [ev] = await db.select().from(emergencyEvents).where(eq(emergencyEvents.userId, a.id));
    expect(ev!.deliveryStatus).toBe('not_attempted');
    expect(ev!.contactIds).toEqual([mine[0]!.id]);
    expect(res.body.adjusted).toEqual(expect.arrayContaining(['contacts_unverified', 'delivery_status_reset', 'event_contact_refs_dropped']));
  });

  it('never restores consent as granted: imported consents are revoked until granted afresh', async () => {
    const a = await signedUp();
    const file = minimal({
      consentRecords: [
        { id: 'r1', purpose: 'ai_memory', state: 'granted', policyVersion: '2025-01', createdAt: '2025-01-01T00:00:00Z' },
        { id: 'r2', purpose: 'location_sharing', state: 'granted', policyVersion: '2025-01', createdAt: '2025-01-02T00:00:00Z' },
      ],
    });
    const res = await a.c.post('/api/users/import', file);
    expect(res.status).toBe(201);
    const db = await getApiDb();
    const rows = await db.select().from(consentRecords).where(eq(consentRecords.userId, a.id));
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.state === 'revoked')).toBe(true);
  });
  it('imports live journeys as cancelled and drops pending check-ins', async () => {
    const a = await signedUp();
    const file = minimal({
      journeys: [{ id: 'j1', startText: 'A', destinationText: 'B', eta: '2025-01-01T10:00:00Z', status: 'active', missedCheckinDeadline: '2025-01-01T11:00:00Z' }],
      checkIns: [
        { id: 'k1', journeyId: 'j1', dueAt: '2025-01-01T10:30:00Z', status: 'pending' },
        { id: 'k2', journeyId: 'j1', dueAt: '2025-01-01T09:30:00Z', status: 'confirmed', confirmedAt: '2025-01-01T09:31:00Z' },
      ],
    });
    const res = await a.c.post('/api/users/import', file);
    expect(res.status).toBe(201);
    expect(res.body.skipped.checkIns).toBe(1);
    const db = await getApiDb();
    const [j] = await db.select().from(journeys).where(eq(journeys.userId, a.id));
    expect(j!.status).toBe('cancelled');
    expect(j!.missedCheckinDeadline).toBeNull();
    expect(await db.select().from(checkIns).where(eq(checkIns.journeyId, j!.id))).toHaveLength(1);
  });

  it('re-encrypts sensitive fields and reports rows skipped for missing text', async () => {
    const a = await signedUp();
    const res = await a.c.post(
      '/api/users/import',
      minimal({
        encryptedFields: 'excluded',
        incidents: [
          { id: 'i1', category: 'theft', occurredAt: '2025-01-01T00:00:00Z', description: 'secret-description' },
          { id: 'i2', category: 'other', occurredAt: '2025-01-02T00:00:00Z', description: null },
        ],
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.imported.incidents).toBe(1);
    expect(res.body.skipped.incidents).toBe(1);
    const db = await getApiDb();
    const [row] = await db.select().from(incidents).where(eq(incidents.userId, a.id));
    expect(Buffer.from(row!.descriptionEnc).toString('utf8')).not.toContain('secret-description');
  });

  it('answers 503 encryption_not_configured and imports nothing', async () => {
    const a = await signedUp();
    delete process.env.ENCRYPTION_KEY;
    try {
      const res = await a.c.post('/api/users/import', minimal({ trustedContacts: [contact], incidents: [{ id: 'i', category: 'theft', occurredAt: '2025-01-01T00:00:00Z', description: 'x' }] }));
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('encryption_not_configured');
    } finally {
      process.env.ENCRYPTION_KEY = KEY;
    }
    expect((await rowCounts(a.id)).every((n) => n === 0)).toBe(true);
  });

  it('rejects bodies over 2 MB with 413 payload_too_large', async () => {
    const a = await signedUp();
    const big = JSON.stringify(minimal({ note: 'x'.repeat(2.2 * 1024 * 1024) }));
    const res = await a.c.post('/api/users/import', big, { raw: true });
    expect(res.status).toBe(413);
    expect(res.body.error).toBe('payload_too_large');
  });
});
