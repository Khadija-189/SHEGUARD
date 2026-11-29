import type { Request, Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import { cronRuns } from '../../../db/schema.js';
import { authorize } from '../ownedRoute.js';
import { CHECK_IN_JOB } from './checkIns.js';
/**
 * GET /api/cron/status (session required). Returns only when the last Check_In_Job run finished and
 * whether it succeeded. No counts or journey data, so nothing about other users is exposed.
 */
export async function cronStatusHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const [run] = await ctx.db
    .select({ finishedAt: cronRuns.finishedAt, startedAt: cronRuns.startedAt, outcome: cronRuns.outcome })
    .from(cronRuns)
    .where(eq(cronRuns.job, CHECK_IN_JOB))
    .orderBy(desc(cronRuns.startedAt))
    .limit(1);
  const at = run ? (run.finishedAt ?? run.startedAt) : null;
  res.json({ lastRunAt: at ? at.toISOString() : null, outcome: run ? (run.outcome === 'ok' ? 'ok' : 'error') : null });
}
