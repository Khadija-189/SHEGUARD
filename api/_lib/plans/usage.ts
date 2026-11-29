import { and, eq, sql } from 'drizzle-orm';
import { plans, subscriptions, usageCounters } from '../../../db/schema.js';
import type { Db } from '../db.js';

export const GIRL_AI_COUNTER = 'girl_ai_messages';

/** Fallback used only if the seeded `plans` rows are missing (the migration normally creates them). */
const FREE_FALLBACK = { name: 'Free', girlAiDailyLimit: 20, maxContacts: 5 };

export interface PlanLimits {
  name: string;
  girlAiDailyLimit: number;
  maxContacts: number;
}

/** UTC day key (YYYY-MM-DD). */
export function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Start of the next UTC day, when the daily counter resets. */
export function nextUtcReset(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

/** The user's plan limits: latest subscription, else Free. */
export async function getPlanLimits(db: Db, userId: string): Promise<PlanLimits> {
  const subs = await db
    .select({
      name: plans.name,
      girlAiDailyLimit: plans.girlAiDailyLimit,
      maxContacts: plans.maxContacts,
      startedAt: subscriptions.startedAt,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(eq(subscriptions.userId, userId));
  subs.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  if (subs[0]) {
    const { startedAt: _s, ...limits } = subs[0];
    return limits;
  }
  const [free] = await db.select().from(plans).where(eq(plans.name, 'Free'));
  return free
    ? { name: free.name, girlAiDailyLimit: free.girlAiDailyLimit, maxContacts: free.maxContacts }
    : FREE_FALLBACK;
}

/**
 * Atomically counts one Girl AI message for today (UTC). Returns false, without counting, when the
 * limit is already reached. A single upsert statement, so concurrent requests cannot exceed the limit.
 */
export async function tryConsumeAiMessage(db: Db, userId: string, limit: number, now: Date = new Date()): Promise<boolean> {
  if (limit <= 0) return false;
  const rows = await db
    .insert(usageCounters)
    .values({ userId, counterKey: GIRL_AI_COUNTER, day: utcDayKey(now), count: 1 })
    .onConflictDoUpdate({
      target: [usageCounters.userId, usageCounters.counterKey, usageCounters.day],
      set: { count: sql`${usageCounters.count} + 1` },
      setWhere: sql`${usageCounters.count} < ${limit}`,
    })
    .returning({ count: usageCounters.count });
  return rows.length > 0;
}

/** Gives back one counted message after the provider call failed, so a failed call costs nothing. */
export async function refundAiMessage(db: Db, userId: string, now: Date = new Date()): Promise<void> {
  await db
    .update(usageCounters)
    .set({ count: sql`greatest(${usageCounters.count} - 1, 0)` })
    .where(
      and(
        eq(usageCounters.userId, userId),
        eq(usageCounters.counterKey, GIRL_AI_COUNTER),
        eq(usageCounters.day, utcDayKey(now)),
      ),
    );
}

export async function getAiUsageToday(db: Db, userId: string, now: Date = new Date()): Promise<number> {
  const [row] = await db
    .select({ count: usageCounters.count })
    .from(usageCounters)
    .where(
      and(
        eq(usageCounters.userId, userId),
        eq(usageCounters.counterKey, GIRL_AI_COUNTER),
        eq(usageCounters.day, utcDayKey(now)),
      ),
    );
  return row?.count ?? 0;
}
