import type { Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { emergencyEvents, notificationDeliveries } from '../../../db/schema.js';
import { DatabaseNotConfiguredError, getApiDb, type Db } from '../db.js';

export const TWILIO_WEBHOOK_PATH = '/api/notifications/webhooks/twilio';

/**
 * The public URL Twilio calls. Taken from configuration only (TWILIO_WEBHOOK_URL, else SITE_URL + path),
 * never from request headers, because Twilio signs the exact URL it was given.
 */
export function twilioWebhookUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const override = env.TWILIO_WEBHOOK_URL?.trim();
  if (override) return override;
  const site = env.SITE_URL?.trim().replace(/\/+$/, '');
  return site ? `${site}${TWILIO_WEBHOOK_PATH}` : null;
}

type Params = Record<string, string | string[] | undefined>;

/** Twilio's scheme: base64(HMAC-SHA1(authToken, url + each param name and value, sorted by name)). */
export function computeTwilioSignature(authToken: string, url: string, params: Params): string {
  let data = url;
  for (const key of Object.keys(params).sort()) {
    const v = params[key];
    const values = Array.isArray(v) ? [...v].sort() : [v ?? ''];
    for (const x of values) data += key + x;
  }
  return createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
}

export function verifyTwilioSignature(authToken: string, url: string, params: Params, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = Buffer.from(computeTwilioSignature(authToken, url, params));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type DeliveryState = 'sent_to_provider' | 'delivered' | 'failed';

/** Maps a Twilio MessageStatus to our state; null means ignore. */
export function mapTwilioStatus(status: unknown): DeliveryState | null {
  switch (typeof status === 'string' ? status.toLowerCase() : '') {
    case 'queued':
    case 'accepted':
    case 'sending':
    case 'sent':
      return 'sent_to_provider';
    case 'delivered':
      return 'delivered';
    case 'undelivered':
    case 'failed':
      return 'failed';
    default:
      return null;
  }
}

/** Aggregate for an event: 'delivered' only if at least one contact is confirmed delivered. */
export function aggregateStatus(statuses: string[]): 'delivered' | 'sent_to_provider' | 'failed' | null {
  if (statuses.length === 0) return null;
  if (statuses.includes('delivered')) return 'delivered';
  if (statuses.includes('sent_to_provider')) return 'sent_to_provider';
  return 'failed';
}

async function applyStatus(db: Db, sid: string, next: DeliveryState): Promise<void> {
  // Only a row still at 'sent_to_provider' may move; delivered/failed are final, so late or repeated callbacks are no-ops.
  if (next !== 'sent_to_provider') {
    await db
      .update(notificationDeliveries)
      .set({ status: next, updatedAt: new Date() })
      .where(and(eq(notificationDeliveries.providerMessageId, sid), eq(notificationDeliveries.status, 'sent_to_provider')));
  }
  const [row] = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.providerMessageId, sid));
  if (!row?.emergencyEventId) return;
  const rows = await db
    .select({ status: notificationDeliveries.status })
    .from(notificationDeliveries)
    .where(eq(notificationDeliveries.emergencyEventId, row.emergencyEventId));
  const aggregate = aggregateStatus(rows.map((r) => r.status));
  if (aggregate) await db.update(emergencyEvents).set({ deliveryStatus: aggregate }).where(eq(emergencyEvents.id, row.emergencyEventId));
}

/** POST /api/notifications/webhooks/twilio (form-encoded). The signature is verified before any database access. */
export async function twilioWebhookHandler(req: Request, res: Response): Promise<void> {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const url = twilioWebhookUrl();
  if (!authToken || !url) {
    res.status(503).json({ error: 'webhook_not_configured' });
    return;
  }
  const params: Params = req.body && typeof req.body === 'object' ? (req.body as Params) : {};
  const header = req.headers['x-twilio-signature'];
  if (!verifyTwilioSignature(authToken, url, params, typeof header === 'string' ? header : undefined)) {
    res.status(403).json({ error: 'invalid_signature' });
    return;
  }
  const sid = typeof params.MessageSid === 'string' ? params.MessageSid : typeof params.SmsSid === 'string' ? params.SmsSid : '';
  const next = mapTwilioStatus(params.MessageStatus ?? params.SmsStatus);
  // Placeholder ids ('failed:*', 'unknown:*') are ours, never Twilio's.
  if (!sid || !next || /^(failed|unknown):/.test(sid) || sid.length > 100) {
    res.status(200).json({ ok: true, ignored: true });
    return;
  }
  try {
    await applyStatus(await getApiDb(), sid, next);
  } catch (e) {
    res.status(e instanceof DatabaseNotConfiguredError ? 503 : 500).json({ error: e instanceof DatabaseNotConfiguredError ? 'database_not_configured' : 'internal_error' });
    return;
  }
  res.status(200).json({ ok: true });
}
