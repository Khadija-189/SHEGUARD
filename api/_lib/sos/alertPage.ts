import { Router, type Request, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { emergencyEvents, users } from '../../../db/schema.js';
import { getApiDb, isDatabaseConfigured } from '../db.js';
import { rateLimit } from '../rateLimit.js';
import { mapUrlFor } from '../guardians/alerts.js';
import { ALERT_ACTIVE_MS, alertTokenHash } from './events.js';

const tokenSchema = z.string().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/);

export type AlertStatus = 'active' | 'safe' | 'ended';

/** GET /api/alerts/:token (public). Shows only the one event the token belongs to, for 24 hours. */
export async function alertViewHandler(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'database_not_configured' });
    return;
  }
  const db = await getApiDb();
  const limit = await rateLimit(req, 'guardianPublic', db);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  const token = tokenSchema.safeParse(req.params.token);
  if (!token.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const [row] = await db
    .select({ event: emergencyEvents, displayName: users.displayName, phone: users.phone })
    .from(emergencyEvents)
    .innerJoin(users, eq(users.id, emergencyEvents.userId))
    .where(eq(emergencyEvents.alertTokenHash, alertTokenHash(token.data)));
  const ev = row?.event;
  const now = Date.now();
  // Unknown, expired and test events all look the same: nothing to see here.
  if (!ev || ev.mode !== 'real' || !ev.alertTokenExpiresAt || ev.alertTokenExpiresAt.getTime() <= now) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const status: AlertStatus = ev.status === 'cancelled' ? 'safe' : now - ev.createdAt.getTime() > ALERT_ACTIVE_MS ? 'ended' : 'active';
  const hasLocation = ev.locationConsent && ev.lat !== null && ev.lng !== null;
  res.json({
    name: row!.displayName?.trim() || 'A SHEGUARD user',
    status,
    startedAt: (ev.occurredAt ?? ev.createdAt).toISOString(),
    updatedAt: (status === 'safe' && ev.cancelledAt ? ev.cancelledAt : (ev.locationUpdatedAt ?? ev.createdAt)).toISOString(),
    lat: hasLocation ? ev.lat : null,
    lng: hasLocation ? ev.lng : null,
    accuracy: hasLocation ? ev.accuracy : null,
    mapUrl: hasLocation ? mapUrlFor(ev.lat, ev.lng) : null,
    battery: ev.battery,
    phone: row!.phone ?? null,
    expiresAt: ev.alertTokenExpiresAt.toISOString(),
  });
}

/** Mounted at /api/alerts. */
export function alertsRouter(): Router {
  const router = Router();
  router.get('/:token', alertViewHandler);
  return router;
}
