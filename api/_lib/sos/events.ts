import type { Request, Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { emergencyEvents, notificationDeliveries } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { decryptField, encryptField } from '../crypto.ts';
import type { Db } from '../db.ts';
import { authorize, idParam, invalid, notFound, resolveOwnContactIds } from '../ownedRoute.ts';
import { parseBody, sosCreateSchema, sosUpdateSchema } from '../validation/index.ts';

type EventRow = typeof emergencyEvents.$inferSelect;
type DeliveryRow = typeof notificationDeliveries.$inferSelect;

function aad(userId: string): string {
  return `emergency_events.message_enc:${userId}`;
}

function view(row: EventRow, deliveries: DeliveryRow[] = []) {
  return {
    id: row.id,
    mode: row.mode,
    status: row.status,
    locationConsent: row.locationConsent,
    lat: row.lat,
    lng: row.lng,
    message: row.messageEnc ? decryptField(row.messageEnc, aad(row.userId)) : null,
    contactIds: row.contactIds as string[],
    deliveryStatus: row.deliveryStatus,
    createdAt: row.createdAt.toISOString(),
    // Delivery rows are written only by the provider integration; test events never have any.
    deliveries: deliveries.map((d) => ({
      contactId: d.contactId,
      status: d.status,
      updatedAt: d.updatedAt.toISOString(),
    })),
  };
}

async function deliveriesFor(db: Db, eventId: string): Promise<DeliveryRow[]> {
  return db.select().from(notificationDeliveries).where(eq(notificationDeliveries.emergencyEventId, eventId));
}

/** GET /api/sos: the user's Emergency_Events, newest first. */
export async function listSosHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const rows = await ctx.db
    .select()
    .from(emergencyEvents)
    .where(eq(emergencyEvents.userId, ctx.user.id))
    .orderBy(desc(emergencyEvents.createdAt))
    .limit(100);
  res.json({ events: rows.map((r) => view(r)) });
}

/** POST /api/sos: records an Emergency_Event. Never sends anything and never reports a provider delivery state. */
export async function createSosHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true, route: 'sos' });
  if (!ctx) return;
  const parsed = parseBody(sosCreateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const input = parsed.data;
  const contactIds = await resolveOwnContactIds(ctx.db, ctx.user.id, input.contactIds);
  if (!contactIds) return invalid(res, { contactIds: 'unknown_contact' });
  const [row] = await ctx.db
    .insert(emergencyEvents)
    .values({
      userId: ctx.user.id,
      mode: input.mode,
      locationConsent: input.locationConsent,
      lat: input.locationConsent ? (input.lat ?? null) : null,
      lng: input.locationConsent ? (input.lng ?? null) : null,
      messageEnc: input.message ? encryptField(input.message, aad(ctx.user.id)) : null,
      contactIds,
      // Test events can never carry a delivery state; live events are 'not_attempted' unless the user prepared a native message.
      deliveryStatus: input.mode === 'test' ? 'not_attempted' : (input.deliveryStatus ?? 'not_attempted'),
    })
    .returning();
  await writeAuditLog(ctx.user.id, 'sos.create', 'emergency_event', row!.id, { status: input.mode }, ctx.db);
  res.status(201).json({ event: view(row!) });
}

async function findOwned(ctx: { db: Db; user: { id: string } }, id: string): Promise<EventRow | undefined> {
  const [row] = await ctx.db
    .select()
    .from(emergencyEvents)
    .where(and(eq(emergencyEvents.id, id), eq(emergencyEvents.userId, ctx.user.id)));
  return row;
}

/** GET /api/sos/:id */
export async function getSosHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const row = await findOwned(ctx, id);
  if (!row) return notFound(res);
  res.json({ event: view(row, await deliveriesFor(ctx.db, row.id)) });
}

/** PATCH /api/sos/:id: the user may cancel, or mark a live event "prepared". Provider delivery states are not settable. */
export async function updateSosHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const parsed = parseBody(sosUpdateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const row = await findOwned(ctx, id);
  if (!row) return notFound(res);
  const patch: Partial<typeof emergencyEvents.$inferInsert> = {};
  if (parsed.data.status) patch.status = parsed.data.status;
  if (parsed.data.deliveryStatus) {
    if (row.mode === 'test') return invalid(res, { deliveryStatus: 'not_allowed_in_test_mode' });
    // Only upgrade from not_attempted; never overwrite a provider-reported state.
    if (row.deliveryStatus !== 'not_attempted' && row.deliveryStatus !== 'prepared') {
      return invalid(res, { deliveryStatus: 'not_allowed' });
    }
    patch.deliveryStatus = parsed.data.deliveryStatus;
  }
  const [updated] = await ctx.db
    .update(emergencyEvents)
    .set(patch)
    .where(and(eq(emergencyEvents.id, id), eq(emergencyEvents.userId, ctx.user.id)))
    .returning();
  await writeAuditLog(ctx.user.id, 'sos.update', 'emergency_event', id, { status: updated!.status }, ctx.db);
  res.json({ event: view(updated!, await deliveriesFor(ctx.db, id)) });
}
