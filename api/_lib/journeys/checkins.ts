import type { Request, Response } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { checkIns } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { authorize, idParam, invalid, notFound } from '../ownedRoute.ts';
import { checkInCreateSchema, parseBody } from '../validation/index.ts';
import { checkInView, findOwnedJourney, type CheckInRow } from './journeys.ts';

/** GET /api/journeys/:id/checkins */
export async function listCheckInsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  if (!(await findOwnedJourney(ctx.db, ctx.user.id, id))) return notFound(res);
  const rows = await ctx.db.select().from(checkIns).where(eq(checkIns.journeyId, id)).orderBy(asc(checkIns.dueAt));
  res.json({ checkIns: rows.map(checkInView) });
}

/**
 * POST /api/journeys/:id/checkins: the user confirms a check-in on an active journey. With `checkinId` it
 * confirms that scheduled check-in; otherwise the earliest pending one, or an ad-hoc confirmed record.
 */
export async function createCheckInHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const parsed = parseBody(checkInCreateSchema, req.body ?? {});
  if (!parsed.ok) return invalid(res, parsed.errors);
  const journey = await findOwnedJourney(ctx.db, ctx.user.id, id);
  if (!journey) return notFound(res);
  if (journey.status !== 'active') {
    res.status(409).json({ error: 'journey_not_active' });
    return;
  }
  const now = new Date();
  let target: CheckInRow | undefined;
  if (parsed.data.checkinId) {
    [target] = await ctx.db
      .select()
      .from(checkIns)
      .where(and(eq(checkIns.id, parsed.data.checkinId), eq(checkIns.journeyId, id)));
    if (!target) return notFound(res);
    if (target.status === 'confirmed') {
      res.status(409).json({ error: 'already_confirmed' });
      return;
    }
  } else {
    [target] = await ctx.db
      .select()
      .from(checkIns)
      .where(and(eq(checkIns.journeyId, id), eq(checkIns.status, 'pending')))
      .orderBy(asc(checkIns.dueAt))
      .limit(1);
  }
  let row: CheckInRow | undefined;
  if (target) {
    [row] = await ctx.db
      .update(checkIns)
      .set({ status: 'confirmed', confirmedAt: now })
      .where(eq(checkIns.id, target.id))
      .returning();
  } else {
    [row] = await ctx.db
      .insert(checkIns)
      .values({ journeyId: id, dueAt: now, confirmedAt: now, status: 'confirmed' })
      .returning();
  }
  await writeAuditLog(ctx.user.id, 'checkin.confirm', 'journey', id, {}, ctx.db);
  res.status(201).json({ checkIn: checkInView(row!) });
}
