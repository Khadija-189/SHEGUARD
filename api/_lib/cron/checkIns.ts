import type { Request, Response } from 'express';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { checkIns, cronRuns, journeyContacts, journeys, notificationDeliveries, trustedContacts } from '../../../db/schema.js';
import { getApiDb, type Db } from '../db.js';
import { getNotificationProvider, type NotificationProvider } from '../providers/notification.js';

export const CHECK_IN_JOB = 'check-ins';

/** Constant-time check of `Authorization: Bearer <CRON_SECRET>` (both sides hashed so lengths do not leak). */
export function cronAuthorized(header: string | undefined, secret: string): boolean {
  const match = /^Bearer (.+)$/.exec(header ?? '');
  if (!match) return false;
  const a = createHash('sha256').update(match[1]!).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}

interface Claimed {
  id: string;
  journeyId: string;
  userId: string;
}

/**
 * Atomically claims overdue pending check-ins on active journeys. One statement: the row-locking subquery
 * (FOR UPDATE SKIP LOCKED) and the UPDATE run in a single implicit transaction, so a concurrent sweep skips
 * rows this one holds and never sees them as pending afterwards. Works on the Neon HTTP driver, which has no
 * interactive transactions.
 */
async function claimOverdue(db: Db, now: Date): Promise<Claimed[]> {
  const res = (await db.execute(sql`
    UPDATE check_ins SET status = 'missed'
    WHERE id IN (
      SELECT c.id FROM check_ins c
      JOIN journeys j ON j.id = c.journey_id
      WHERE c.status = 'pending' AND c.due_at <= ${now.toISOString()}::timestamptz AND j.status = 'active'
      ORDER BY c.due_at
      FOR UPDATE OF c SKIP LOCKED
    )
    RETURNING id, journey_id AS "journeyId", (SELECT user_id FROM journeys WHERE id = check_ins.journey_id) AS "userId"
  `)) as unknown as { rows?: Claimed[] } | Claimed[];
  return Array.isArray(res) ? res : (res.rows ?? []);
}

export interface SweepResult {
  outcome: 'ok' | 'error';
  missed: number;
  notified: number;
  failed: number;
  reason: string | null;
}

async function notifyJourney(
  db: Db,
  provider: NotificationProvider,
  journeyId: string,
  checkInId: string,
): Promise<{ sent: number; failed: number; reason: string | null }> {
  const [journey] = await db.select().from(journeys).where(eq(journeys.id, journeyId));
  if (!journey || !journey.shareConsent) return { sent: 0, failed: 0, reason: 'no_share_consent' };
  const links = await db.select().from(journeyContacts).where(eq(journeyContacts.journeyId, journeyId));
  const ids = links.map((l) => l.contactId);
  const contacts = ids.length
    ? await db
        .select()
        .from(trustedContacts)
        .where(and(eq(trustedContacts.userId, journey.userId), inArray(trustedContacts.id, ids)))
    : [];
  const eligible = contacts.filter((c) => !c.disabled && c.verificationState === 'verified' && c.notifyCheckin);
  if (eligible.length === 0) return { sent: 0, failed: 0, reason: 'no_eligible_contacts' };
  if (!provider.configured) return { sent: 0, failed: 0, reason: 'notification_not_configured' };
  let sent = 0;
  let failed = 0;
  const body = 'SHEGUARD safety alert: a scheduled check-in was missed on a journey shared with you. Please try to contact them.';
  for (const c of eligible) {
    const r = await provider.send({ to: c.phone, body });
    const status = r.status === 'accepted' ? 'sent_to_provider' : 'failed';
    const messageId = r.providerMessageId ?? `${status === 'failed' ? 'failed' : 'unknown'}:${randomUUID()}`;
    await db.insert(notificationDeliveries).values({ checkinId: checkInId, contactId: c.id, providerMessageId: messageId, status });
    if (status === 'sent_to_provider') sent++;
    else failed++;
  }
  return { sent, failed, reason: null };
}

/** One Check_In_Job sweep. Records a cron_runs row whatever happens. */
export async function runCheckInSweep(db: Db, provider: NotificationProvider = getNotificationProvider(), now = new Date()): Promise<SweepResult> {
  const result: SweepResult = { outcome: 'ok', missed: 0, notified: 0, failed: 0, reason: null };
  try {
    const claimed = await claimOverdue(db, now);
    result.missed = claimed.length;
    // One message per journey per sweep, attached to its earliest overdue check-in.
    const byJourney = new Map<string, Claimed[]>();
    for (const c of claimed) byJourney.set(c.journeyId, [...(byJourney.get(c.journeyId) ?? []), c]);
    const reasons = new Set<string>();
    for (const [journeyId, group] of byJourney) {
      const first = group[0]!;
      const out = await notifyJourney(db, provider, journeyId, first.id);
      result.notified += out.sent;
      result.failed += out.failed;
      if (out.reason) {
        reasons.add(out.reason);
        await db
          .update(checkIns)
          .set({ missedNotifyReason: out.reason })
          .where(inArray(checkIns.id, group.map((g) => g.id)));
      }
    }
    if (reasons.has('notification_not_configured')) result.reason = 'notification_not_configured';
    else if (reasons.size) result.reason = [...reasons].sort().join(',');
  } catch {
    result.outcome = 'error';
    result.reason = 'sweep_failed';
  }
  await db.insert(cronRuns).values({
    job: CHECK_IN_JOB,
    startedAt: now,
    finishedAt: new Date(),
    outcome: result.outcome,
    missedCount: result.missed,
    notifiedCount: result.notified,
    failedCount: result.failed,
    reason: result.reason,
  });
  return result;
}

/** GET /api/cron/check-ins: Vercel Cron (or an external scheduler) with `Authorization: Bearer $CRON_SECRET`. */
export async function checkInsCronHandler(req: Request, res: Response): Promise<void> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    res.status(503).json({ error: 'cron_not_configured' });
    return;
  }
  if (!cronAuthorized(req.headers.authorization, secret)) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  let db: Db;
  try {
    db = await getApiDb();
  } catch {
    res.status(503).json({ error: 'database_not_configured' });
    return;
  }
  const r = await runCheckInSweep(db);
  res.status(r.outcome === 'ok' ? 200 : 500).json(r);
}
