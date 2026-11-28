import type { Request, Response } from 'express';
import { count, gt, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { emergencyEvents, journeys, sessions, usageEvents, users } from '../../../db/schema.ts';
import { MIN_GROUP_SIZE } from '../../../src/shared/analyticsEvents.ts';
import { adminRead, invalidRequest } from './gate.ts';

const query = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) }).strict();

/** Users whose most recent `analytics` consent record is `granted`. */
const CONSENTED = sql`(select user_id from (select distinct on (user_id) user_id, state from consent_records where purpose = 'analytics' order by user_id, created_at desc) c where c.state = 'granted')`;

/** Counts below the minimum group size are shown as '<5' so small groups cannot identify individuals. */
export const maskSmallCount = (n: number): number | '<5' => (n < MIN_GROUP_SIZE ? '<5' : n);

/**
 * GET /api/admin/analytics. Aggregate counts only; no per-user data, message contents, locations,
 * cycle data or memory. Account-level operational counts (users, signups, sessions) cover everyone.
 * Behaviour counts (SOS events by mode, journeys) include only users with analytics consent granted.
 */
export async function analyticsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminRead(req, res);
  if (!ctx) return;
  const parsed = query.safeParse(req.query);
  if (!parsed.success) return invalidRequest(res);
  const { db } = ctx;
  const now = new Date();
  const since = new Date(now.getTime() - parsed.data.days * 86_400_000);

  const [total] = await db.select({ n: count() }).from(users);
  const [verified] = await db.select({ n: count() }).from(users).where(sql`${users.emailVerifiedAt} is not null`);
  const [suspended] = await db.select({ n: count() }).from(users).where(sql`${users.suspendedAt} is not null`);
  const [active] = await db.select({ n: count() }).from(sessions).where(gt(sessions.expiresAt, now));
  const [consented] = await db.select({ n: count() }).from(users).where(sql`${users.id} in ${CONSENTED}`);

  const day = sql<string>`to_char(${users.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const signupRows = await db
    .select({ day, n: count() })
    .from(users)
    .where(gte(users.createdAt, since))
    .groupBy(day);

  const sosRows = await db
    .select({ mode: emergencyEvents.mode, n: count() })
    .from(emergencyEvents)
    .where(sql`${emergencyEvents.userId} in ${CONSENTED} and ${emergencyEvents.createdAt} >= ${since.toISOString()}`)
    .groupBy(emergencyEvents.mode);
  const journeyRows = await db
    .select({ status: journeys.status, n: count() })
    .from(journeys)
    .where(sql`${journeys.userId} in ${CONSENTED} and ${journeys.createdAt} >= ${since.toISOString()}`)
    .groupBy(journeys.status);

  const eventDay = sql<string>`to_char(${usageEvents.day}, 'YYYY-MM-DD')`;
  const eventRows = await db
    .select({ name: usageEvents.name, day: eventDay, n: count() })
    .from(usageEvents)
    .where(gte(usageEvents.day, since.toISOString().slice(0, 10)))
    .groupBy(usageEvents.name, usageEvents.day);

  const sosByMode: Record<string, number> = { real: 0, test: 0 };
  for (const r of sosRows) sosByMode[r.mode] = Number(r.n);
  const journeysByStatus: Record<string, number> = {};
  for (const r of journeyRows) journeysByStatus[r.status] = Number(r.n);

  res.json({
    windowDays: parsed.data.days,
    generatedAt: now.toISOString(),
    users: { total: Number(total?.n ?? 0), emailVerified: Number(verified?.n ?? 0), suspended: Number(suspended?.n ?? 0) },
    signupsPerDay: signupRows.map((r) => ({ day: r.day, count: Number(r.n) })).sort((a, b) => a.day.localeCompare(b.day)),
    activeSessions: Number(active?.n ?? 0),
    eventsPerDay: eventRows
      .map((r) => ({ name: r.name, day: r.day, count: maskSmallCount(Number(r.n)) }))
      .sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name)),
    minGroupSize: MIN_GROUP_SIZE,
    behaviour: {
      basis: 'analytics_consent_granted',
      consentedUsers: Number(consented?.n ?? 0),
      sosEventsByMode: sosByMode,
      journeysByStatus,
      journeysTotal: Object.values(journeysByStatus).reduce((a, b) => a + b, 0),
    },
  });
}
