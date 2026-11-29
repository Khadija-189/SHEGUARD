import type { Request, Response } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { cronRuns } from '../../../db/schema.js';
import { CHECK_IN_JOB } from '../cron/checkIns.js';
import { adminRead } from './gate.js';

export type BaseHealth = () => Record<string, unknown>;

/** GET /api/admin/health: the public /api/health body plus DB reachability and the last Check_In_Job run. */
export function adminHealthHandler(base: BaseHealth) {
  return async (req: Request, res: Response): Promise<void> => {
    const ctx = await adminRead(req, res);
    if (!ctx) return;
    let database: 'reachable' | 'unreachable' = 'reachable';
    let lastCheckInRun: { at: string; outcome: 'ok' | 'error' } | null = null;
    try {
      await ctx.db.execute(sql`select 1`);
      const [run] = await ctx.db
        .select({ finishedAt: cronRuns.finishedAt, startedAt: cronRuns.startedAt, outcome: cronRuns.outcome })
        .from(cronRuns)
        .where(eq(cronRuns.job, CHECK_IN_JOB))
        .orderBy(desc(cronRuns.startedAt))
        .limit(1);
      if (run) lastCheckInRun = { at: (run.finishedAt ?? run.startedAt).toISOString(), outcome: run.outcome === 'ok' ? 'ok' : 'error' };
    } catch {
      database = 'unreachable';
    }
    res.json({ ...base(), databaseReachability: database, lastCheckInRun });
  };
}
