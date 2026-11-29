// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { checkIns, cronRuns, journeyContacts, journeys, notificationDeliveries, trustedContacts, users } from '../db/schema.js';
import { getApiDb } from '../api/_lib/db.js';
import { NullNotificationProvider, setNotificationProvider, type NotificationMessage, type NotificationProvider } from '../api/_lib/providers/notification.js';
import { createApp } from './index.js';

const originalEnv = { ...process.env };
const SECRET = 'cron-secret-for-tests';
const PHONE = '+4915112345678';
let app: ReturnType<typeof createApp>;
let userId: string;

class FakeProvider implements NotificationProvider {
  readonly configured = true;
  sent: NotificationMessage[] = [];
  async send(m: NotificationMessage) {
    this.sent.push(m);
    return { status: 'accepted' as const, providerMessageId: `SM${this.sent.length}-${Math.random()}` };
  }
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.CRON_SECRET = SECRET;
  const db = await getApiDb();
  app = createApp({ allowedOrigins: [] });
  const [u] = await db.insert(users).values({ email: 'cron@example.com', passwordHash: 'x' }).returning();
  userId = u!.id;
}, 90000);
afterEach(() => setNotificationProvider(undefined));
afterAll(() => {
  process.env = originalEnv;
});

const sweep = (token: string | null = SECRET) => {
  const r = request(app).get('/api/cron/check-ins');
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};

async function seed(opts: { share?: boolean; status?: string; contact?: Partial<typeof trustedContacts.$inferInsert>; dueMinutes?: number } = {}) {
  const db = await getApiDb();
  const [c] = await db.insert(trustedContacts).values({ userId, name: 'C', phone: PHONE, verificationState: 'verified', ...opts.contact }).returning();
  const [j] = await db
    .insert(journeys)
    .values({ userId, startText: 'a', destinationText: 'b', eta: new Date(Date.now() + 3600_000), status: opts.status ?? 'active', shareConsent: opts.share ?? true })
    .returning();
  await db.insert(journeyContacts).values({ journeyId: j!.id, contactId: c!.id });
  const [ci] = await db
    .insert(checkIns)
    .values({ journeyId: j!.id, dueAt: new Date(Date.now() - (opts.dueMinutes ?? 10) * 60_000) })
    .returning();
  return { checkInId: ci!.id, journeyId: j!.id };
}
const statusOf = async (id: string) => {
  const db = await getApiDb();
  return (await db.select().from(checkIns).where(eq(checkIns.id, id)))[0]!;
};
const deliveriesOf = async (id: string) => {
  const db = await getApiDb();
  return db.select().from(notificationDeliveries).where(eq(notificationDeliveries.checkinId, id));
};

describe('GET /api/cron/check-ins', () => {
  it('rejects missing and wrong secrets with 401', async () => {
    expect((await sweep(null)).status).toBe(401);
    expect((await sweep('wrong')).status).toBe(401);
  });

  it('answers 503 cron_not_configured when CRON_SECRET is unset', async () => {
    delete process.env.CRON_SECRET;
    const res = await sweep();
    process.env.CRON_SECRET = SECRET;
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('cron_not_configured');
  });

  it('marks overdue check-ins missed once and notifies once, even for concurrent sweeps', async () => {
    const p = new FakeProvider();
    setNotificationProvider(p);
    const { checkInId } = await seed();
    const [r1, r2] = await Promise.all([sweep(), sweep()]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    expect(r1.body.missed + r2.body.missed).toBe(1);
    expect((await statusOf(checkInId)).status).toBe('missed');
    expect(p.sent).toHaveLength(1);
    const rows = await deliveriesOf(checkInId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('sent_to_provider');
    const again = await sweep();
    expect(again.body.missed).toBe(0);
    expect(p.sent).toHaveLength(1);
  });

  it('leaves future check-ins and inactive journeys alone', async () => {
    const p = new FakeProvider();
    setNotificationProvider(p);
    const future = await seed({ dueMinutes: -30 });
    const cancelled = await seed({ status: 'cancelled' });
    await sweep();
    expect((await statusOf(future.checkInId)).status).toBe('pending');
    expect((await statusOf(cancelled.checkInId)).status).toBe('pending');
    const db = await getApiDb();
    await db.delete(checkIns).where(inArray(checkIns.id, [future.checkInId, cancelled.checkInId]));
  });

  it('does not notify without share consent, verification or contact consent, but still marks missed', async () => {
    const p = new FakeProvider();
    setNotificationProvider(p);
    const noShare = await seed({ share: false });
    const unverified = await seed({ contact: { verificationState: 'unverified' } });
    const noConsent = await seed({ contact: { notifyCheckin: false } });
    const res = await sweep();
    expect(res.body.missed).toBe(3);
    expect(p.sent).toHaveLength(0);
    for (const s of [noShare, unverified, noConsent]) {
      expect((await statusOf(s.checkInId)).status).toBe('missed');
      expect(await deliveriesOf(s.checkInId)).toHaveLength(0);
    }
  });

  it('records notification_not_configured honestly when no provider is set', async () => {
    setNotificationProvider(new NullNotificationProvider());
    const { checkInId } = await seed();
    const res = await sweep();
    expect(res.body).toMatchObject({ outcome: 'ok', missed: 1, notified: 0, reason: 'notification_not_configured' });
    const row = await statusOf(checkInId);
    expect(row.status).toBe('missed');
    expect(row.missedNotifyReason).toBe('notification_not_configured');
    expect(await deliveriesOf(checkInId)).toHaveLength(0);
  });

  it('records every job run', async () => {
    const db = await getApiDb();
    const before = (await db.select().from(cronRuns)).length;
    setNotificationProvider(new FakeProvider());
    await seed();
    await sweep();
    const runs = await db.select().from(cronRuns);
    expect(runs.length).toBe(before + 1);
    const last = runs.sort((x, y) => x.startedAt.getTime() - y.startedAt.getTime()).at(-1)!;
    expect(last).toMatchObject({ job: 'check-ins', outcome: 'ok', missedCount: 1, notifiedCount: 1, failedCount: 0 });
    expect(last.finishedAt).not.toBeNull();
  });
});
