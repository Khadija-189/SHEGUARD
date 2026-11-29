import { and, desc, eq } from 'drizzle-orm';
import { consentRecords } from '../../../db/schema.js';
import { estimateNextPeriod } from '../../../src/shared/cycle.js';
import type { Db } from '../db.js';
import { loadStartDates } from './records.js';

export const CYCLE_SHARING_PURPOSE = 'cycle_sharing_with_ai';

/** The only cycle data Girl AI may see. No symptoms, no flow, no notes. */
export interface CycleSummaryForPrompt {
  lastPeriodStart: string;
  recordCount: number;
  averageCycleLengthDays: number | null;
  estimatedNextWindow: { earliest: string; latest: string } | null;
  label: string;
}

async function latestState(db: Db, userId: string, purpose: string): Promise<string | null> {
  const [row] = await db
    .select({ state: consentRecords.state })
    .from(consentRecords)
    .where(and(eq(consentRecords.userId, userId), eq(consentRecords.purpose, purpose)))
    .orderBy(desc(consentRecords.createdAt))
    .limit(1);
  return row?.state ?? null;
}

/** True only when the newest consent records for both `ai_memory` and `cycle_sharing_with_ai` are granted (Req 14.10). */
export async function isCycleSharingGranted(userId: string, db: Db): Promise<boolean> {
  return (
    (await latestState(db, userId, 'ai_memory')) === 'granted' &&
    (await latestState(db, userId, CYCLE_SHARING_PURPOSE)) === 'granted'
  );
}

/**
 * Minimal cycle summary for the Girl AI prompt, or null when sharing is not granted or there is no
 * data. Reads only the plain date columns; encrypted symptoms and notes are never touched.
 */
export async function getCycleSummaryForPrompt(userId: string, db: Db): Promise<CycleSummaryForPrompt | null> {
  if (!(await isCycleSharingGranted(userId, db))) return null;
  const starts = await loadStartDates(db, userId);
  if (starts.length === 0) return null;
  const estimate = estimateNextPeriod(starts.map((startDate) => ({ startDate })));
  return {
    lastPeriodStart: starts[starts.length - 1]!,
    recordCount: starts.length,
    averageCycleLengthDays: estimate.status === 'ok' ? estimate.averageCycleLengthDays : null,
    estimatedNextWindow:
      estimate.status === 'ok'
        ? { earliest: estimate.nextPeriod.earliest, latest: estimate.nextPeriod.latest }
        : null,
    label: estimate.label,
  };
}
