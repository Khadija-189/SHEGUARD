import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { emergencyEvents, notificationDeliveries, trustedContacts } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { decryptField, encryptField } from '../crypto.js';
import type { Db } from '../db.js';
import { authorize, idParam, invalid, notFound, resolveOwnContactIds } from '../ownedRoute.js';
import { getNotificationProvider, getPushProvider } from '../providers/notification.js';
import { sendGuardianAlerts, type GuardianAlertResult } from '../guardians/alerts.js';
import { parseBody, sosCreateSchema, sosUpdateSchema } from '../validation/index.js';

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
      guardianLinkId: d.guardianLinkId,
      channel: d.channel,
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

type NotifyResult = { contactId: string; status: 'sent_to_provider' | 'failed' };
type NotifySkip = { contactId: string; reason: 'unverified' | 'no_consent' | 'disabled' | 'already_sent' };
/**
 * POST /api/sos/:id/notify: hands the event's message to the SMS provider for the selected contacts that are
 * verified and consented. 'sent_to_provider' means only that the provider accepted it; 'delivered' is set
 * exclusively by the provider webhook. Test events never send.
 */
export async function notifySosHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true, route: 'sos' });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const row = await findOwned(ctx, id);
  if (!row) return notFound(res);
  if (row.mode === 'test') {
    res.status(409).json({ error: 'test_mode_never_sends' });
    return;
  }
  if (row.status === 'cancelled') {
    res.status(409).json({ error: 'event_cancelled' });
    return;
  }
  const provider = getNotificationProvider();
  const push = getPushProvider();
  if (!provider.configured && !push.configured) {
    res.status(503).json({ error: 'notification_not_configured' });
    return;
  }
  const body = row.messageEnc ? decryptField(row.messageEnc, aad(row.userId)) : null;
  if (provider.configured && !body && !push.configured) return invalid(res, { message: 'required' });
  const ids = row.contactIds as string[];
  const contacts =
    provider.configured && body && ids.length
      ? await ctx.db
          .select()
          .from(trustedContacts)
          .where(and(eq(trustedContacts.userId, ctx.user.id), inArray(trustedContacts.id, ids)))
      : [];
  const existing = await deliveriesFor(ctx.db, id);
  const alreadySent = new Set(existing.filter((d) => d.status !== 'failed' && d.contactId).map((d) => d.contactId as string));
  const guardianAlreadySent = new Set(
    existing.filter((d) => d.channel === 'push' && d.status !== 'failed' && d.guardianLinkId).map((d) => d.guardianLinkId as string),
  );
  const skipped: NotifySkip[] = [];
  const eligible: (typeof contacts)[number][] = [];
  for (const c of contacts) {
    if (alreadySent.has(c.id)) skipped.push({ contactId: c.id, reason: 'already_sent' });
    else if (c.disabled) skipped.push({ contactId: c.id, reason: 'disabled' });
    else if (c.verificationState !== 'verified') skipped.push({ contactId: c.id, reason: 'unverified' });
    else if (!c.notifySos) skipped.push({ contactId: c.id, reason: 'no_consent' });
    else eligible.push(c);
  }
  // Guardian alerts (Web Push) go to every accepted, non-revoked guardian of this user.
  const guardianResults: GuardianAlertResult[] = push.configured
    ? await sendGuardianAlerts(
        ctx.db,
        push,
        { eventId: id, userId: ctx.user.id, createdAt: row.createdAt, lat: row.locationConsent ? row.lat : null, lng: row.locationConsent ? row.lng : null },
        guardianAlreadySent,
      )
    : [];
  if (eligible.length === 0 && guardianResults.length === 0 && guardianAlreadySent.size === 0) {
    res.status(422).json({ error: 'no_eligible_contacts', skipped });
    return;
  }
  const results: NotifyResult[] = [];
  for (const c of eligible) {
    const r = await provider.send({ to: c.phone, body: body! });
    const status = r.status === 'accepted' ? 'sent_to_provider' : 'failed';
    const messageId = r.providerMessageId ?? `${status === 'failed' ? 'failed' : 'unknown'}:${randomUUID()}`;
    // One row per contact: a retry replaces the earlier failed row.
    await ctx.db
      .delete(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.emergencyEventId, id),
          eq(notificationDeliveries.contactId, c.id),
          eq(notificationDeliveries.status, 'failed'),
        ),
      );
    await ctx.db
      .insert(notificationDeliveries)
      .values({ emergencyEventId: id, contactId: c.id, providerMessageId: messageId, status });
    results.push({ contactId: c.id, status });
  }
  const anyAccepted =
    results.some((r) => r.status === 'sent_to_provider') ||
    guardianResults.some((r) => r.status === 'sent_to_provider') ||
    alreadySent.size > 0 ||
    guardianAlreadySent.size > 0;
  const aggregate = row.deliveryStatus === 'delivered' ? 'delivered' : anyAccepted ? 'sent_to_provider' : 'failed';
  const [updated] = await ctx.db
    .update(emergencyEvents)
    .set({ deliveryStatus: aggregate })
    .where(and(eq(emergencyEvents.id, id), eq(emergencyEvents.userId, ctx.user.id)))
    .returning();
  await writeAuditLog(ctx.user.id, 'sos.notify', 'emergency_event', id, { status: aggregate }, ctx.db);
  res.json({ event: view(updated!, await deliveriesFor(ctx.db, id)), results, skipped, guardianResults });
}
