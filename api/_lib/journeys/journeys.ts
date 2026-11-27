import type { Request, Response } from 'express';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { checkIns, journeyContacts, journeys } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import type { Db } from '../db.ts';
import { authorize, idParam, invalid, notFound, resolveOwnContactIds } from '../ownedRoute.ts';
import { journeyCreateSchema, journeyUpdateSchema, parseBody } from '../validation/index.ts';

export type JourneyRow = typeof journeys.$inferSelect;
export type CheckInRow = typeof checkIns.$inferSelect;

/** Allowed status transitions. completed and cancelled are terminal. */
const TRANSITIONS: Record<string, readonly string[]> = {
  planned: ['active', 'cancelled'],
  active: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};
const MAX_SCHEDULED_CHECKINS = 48;

export function checkInView(c: CheckInRow) {
  return {
    id: c.id,
    dueAt: c.dueAt.toISOString(),
    confirmedAt: c.confirmedAt ? c.confirmedAt.toISOString() : null,
    status: c.status,
  };
}

export function journeyView(j: JourneyRow, contactIds: string[], scheduled?: CheckInRow[]) {
  return {
    id: j.id,
    startText: j.startText,
    destinationText: j.destinationText,
    eta: j.eta.toISOString(),
    status: j.status,
    shareConsent: j.shareConsent,
    checkInIntervalMinutes: j.checkInIntervalMinutes,
    missedCheckinDeadline: j.missedCheckinDeadline ? j.missedCheckinDeadline.toISOString() : null,
    arrivedAt: j.arrivedAt ? j.arrivedAt.toISOString() : null,
    createdAt: j.createdAt.toISOString(),
    contactIds,
    ...(scheduled ? { checkIns: scheduled.map(checkInView) } : {}),
  };
}

/** Loads a journey only if it belongs to `userId`; others' rows look identical to missing ones. */
export async function findOwnedJourney(db: Db, userId: string, id: string): Promise<JourneyRow | undefined> {
  const [row] = await db.select().from(journeys).where(and(eq(journeys.id, id), eq(journeys.userId, userId)));
  return row;
}

async function contactIdsFor(db: Db, journeyIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (journeyIds.length === 0) return map;
  const rows = await db.select().from(journeyContacts).where(inArray(journeyContacts.journeyId, journeyIds));
  for (const r of rows) map.set(r.journeyId, [...(map.get(r.journeyId) ?? []), r.contactId]);
  return map;
}

async function replaceContacts(db: Db, journeyId: string, contactIds: string[]): Promise<void> {
  await db.delete(journeyContacts).where(eq(journeyContacts.journeyId, journeyId));
  if (contactIds.length) await db.insert(journeyContacts).values(contactIds.map((contactId) => ({ journeyId, contactId })));
}

/** Creates pending check-ins every `intervalMinutes` from now until the ETA (at most 48). */
async function scheduleCheckIns(db: Db, journeyId: string, intervalMinutes: number | null, eta: Date): Promise<void> {
  if (!intervalMinutes) return;
  const step = intervalMinutes * 60_000;
  const rows: { journeyId: string; dueAt: Date }[] = [];
  for (let t = Date.now() + step; t <= eta.getTime() && rows.length < MAX_SCHEDULED_CHECKINS; t += step) {
    rows.push({ journeyId, dueAt: new Date(t) });
  }
  if (rows.length) await db.insert(checkIns).values(rows);
}

async function cancelPendingCheckIns(db: Db, journeyId: string): Promise<void> {
  await db.delete(checkIns).where(and(eq(checkIns.journeyId, journeyId), eq(checkIns.status, 'pending')));
}

async function detail(db: Db, row: JourneyRow) {
  const contacts = await contactIdsFor(db, [row.id]);
  const scheduled = await db.select().from(checkIns).where(eq(checkIns.journeyId, row.id)).orderBy(asc(checkIns.dueAt));
  return journeyView(row, contacts.get(row.id) ?? [], scheduled);
}

/** GET /api/journeys */
export async function listJourneysHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const rows = await ctx.db
    .select()
    .from(journeys)
    .where(eq(journeys.userId, ctx.user.id))
    .orderBy(desc(journeys.createdAt))
    .limit(100);
  const contacts = await contactIdsFor(ctx.db, rows.map((r) => r.id));
  res.json({ journeys: rows.map((r) => journeyView(r, contacts.get(r.id) ?? [])) });
}

/** POST /api/journeys */
export async function createJourneyHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const parsed = parseBody(journeyCreateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const input = parsed.data;
  const contactIds = await resolveOwnContactIds(ctx.db, ctx.user.id, input.contactIds);
  if (!contactIds) return invalid(res, { contactIds: 'unknown_contact' });
  const eta = new Date(input.eta);
  const status = input.status ?? 'planned';
  const [row] = await ctx.db
    .insert(journeys)
    .values({
      userId: ctx.user.id,
      startText: input.startText,
      destinationText: input.destinationText,
      eta,
      status,
      shareConsent: input.shareConsent ?? false,
      checkInIntervalMinutes: input.checkInIntervalMinutes ?? null,
      missedCheckinDeadline: input.missedCheckinDeadline ? new Date(input.missedCheckinDeadline) : null,
    })
    .returning();
  await replaceContacts(ctx.db, row!.id, contactIds);
  if (status === 'active') await scheduleCheckIns(ctx.db, row!.id, row!.checkInIntervalMinutes, eta);
  await writeAuditLog(ctx.user.id, 'journey.create', 'journey', row!.id, { status }, ctx.db);
  res.status(201).json({ journey: await detail(ctx.db, row!) });
}

/** GET /api/journeys/:id */
export async function getJourneyHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const row = await findOwnedJourney(ctx.db, ctx.user.id, id);
  if (!row) return notFound(res);
  res.json({ journey: await detail(ctx.db, row) });
}

/** PATCH /api/journeys/:id: status transitions and editable fields while the journey is planned or active. */
export async function updateJourneyHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const parsed = parseBody(journeyUpdateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const row = await findOwnedJourney(ctx.db, ctx.user.id, id);
  if (!row) return notFound(res);
  const { status, contactIds: wantedContacts, ...rest } = parsed.data;
  const changesStatus = status !== undefined && status !== row.status;
  if (changesStatus && !TRANSITIONS[row.status]!.includes(status)) {
    res.status(409).json({ error: 'invalid_transition' });
    return;
  }
  const editsFields = Object.keys(rest).length > 0 || wantedContacts !== undefined;
  if (editsFields && (row.status === 'completed' || row.status === 'cancelled')) {
    res.status(409).json({ error: 'journey_closed' });
    return;
  }
  let contactIds: string[] | null = null;
  if (wantedContacts !== undefined) {
    contactIds = await resolveOwnContactIds(ctx.db, ctx.user.id, wantedContacts);
    if (!contactIds) return invalid(res, { contactIds: 'unknown_contact' });
  }
  const patch: Partial<typeof journeys.$inferInsert> = {};
  if (changesStatus) patch.status = status;
  if (rest.eta) patch.eta = new Date(rest.eta);
  if (rest.shareConsent !== undefined) patch.shareConsent = rest.shareConsent;
  if (rest.missedCheckinDeadline) patch.missedCheckinDeadline = new Date(rest.missedCheckinDeadline);
  if (changesStatus && status === 'completed') patch.arrivedAt = new Date();
  let updated = row;
  if (Object.keys(patch).length) {
    const [r] = await ctx.db
      .update(journeys)
      .set(patch)
      .where(and(eq(journeys.id, id), eq(journeys.userId, ctx.user.id)))
      .returning();
    updated = r!;
  }
  if (contactIds) await replaceContacts(ctx.db, id, contactIds);
  if (changesStatus && status === 'active') await scheduleCheckIns(ctx.db, id, updated.checkInIntervalMinutes, updated.eta);
  if (changesStatus && (status === 'completed' || status === 'cancelled')) await cancelPendingCheckIns(ctx.db, id);
  await writeAuditLog(ctx.user.id, 'journey.update', 'journey', id, { status: updated.status }, ctx.db);
  res.json({ journey: await detail(ctx.db, updated) });
}

/** POST /api/journeys/:id/arrive: the user confirms safe arrival; completes the journey and drops pending check-ins. */
export async function arriveJourneyHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const row = await findOwnedJourney(ctx.db, ctx.user.id, id);
  if (!row) return notFound(res);
  if (row.status !== 'active') {
    res.status(409).json({ error: 'invalid_transition' });
    return;
  }
  const [updated] = await ctx.db
    .update(journeys)
    .set({ status: 'completed', arrivedAt: new Date() })
    .where(and(eq(journeys.id, id), eq(journeys.userId, ctx.user.id)))
    .returning();
  await cancelPendingCheckIns(ctx.db, id);
  await writeAuditLog(ctx.user.id, 'journey.arrive', 'journey', id, { status: 'completed' }, ctx.db);
  res.json({ journey: await detail(ctx.db, updated!) });
}

/** DELETE /api/journeys/:id */
export async function deleteJourneyHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const deleted = await ctx.db
    .delete(journeys)
    .where(and(eq(journeys.id, id), eq(journeys.userId, ctx.user.id)))
    .returning({ id: journeys.id });
  if (deleted.length === 0) return notFound(res);
  await writeAuditLog(ctx.user.id, 'journey.delete', 'journey', id, {}, ctx.db);
  res.status(204).end();
}
