import type { Request, Response } from 'express';
import { getApiDb } from '../db.ts';
import { getAiUsageToday, getPlanLimits, nextUtcReset } from '../plans/usage.ts';
import { requireSession } from '../session.ts';

/** GET /api/users/plan: the signed-in user's plan, limits and today's Girl AI usage. Billing is not implemented. */
export async function getPlanHandler(req: Request, res: Response): Promise<void> {
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  res.setHeader('Cache-Control', 'no-store');
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  const limits = await getPlanLimits(db, auth.user.id);
  res.json({
    plan: limits.name,
    girlAiDailyLimit: limits.girlAiDailyLimit,
    maxContacts: limits.maxContacts,
    girlAiUsedToday: await getAiUsageToday(db, auth.user.id),
    resetsAt: nextUtcReset(),
    billingStatus: 'Planned – not implemented',
  });
}
