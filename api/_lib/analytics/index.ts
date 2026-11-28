import { Router, type Request, type Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { consentRecords, usageEvents } from '../../../db/schema.ts';
import { ANALYTICS_EVENT_NAMES, ANALYTICS_ROUTES } from '../../../src/shared/analyticsEvents.ts';
import { guardStateChanging } from '../auth/guard.ts';
import { getApiDb, isDatabaseConfigured } from '../db.ts';
import { requireSession } from '../session.ts';

export const MAX_BATCH = 20;

/**
 * Strict per-event shape: an allowlisted name and, for page_view only, an allowlisted route name.
 * Any other key (free text, coordinates, ids, query strings) makes the whole batch invalid.
 */
const eventSchema = z
  .object({
    name: z.enum(ANALYTICS_EVENT_NAMES),
    route: z.enum(ANALYTICS_ROUTES).optional(),
  })
  .strict();
const bodySchema = z.object({ events: z.array(eventSchema).min(1).max(MAX_BATCH) }).strict();

export const dayBucket = (d: Date): string => d.toISOString().slice(0, 10);

/** Name stored for a page view: `page_view:<route>`; feature events keep their own name. */
export function storedName(e: z.infer<typeof eventSchema>): string {
  return e.name === 'page_view' ? `page_view:${e.route ?? 'other'}` : e.name;
}

/**
 * POST /api/analytics/events. CSRF + rate limit. Stores only (user id, event name, UTC day) and only
 * when the signed-in user's newest `analytics` consent is granted. Everything else is dropped.
 */
export async function eventsHandler(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!(await guardStateChanging(req, res, 'default'))) return;
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_request' });
    return;
  }
  const events = parsed.data.events;
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  if (!auth.ok) {
    // Anonymous: nothing is stored.
    res.json({ accepted: 0, dropped: events.length });
    return;
  }
  const [latest] = await db
    .select({ state: consentRecords.state })
    .from(consentRecords)
    .where(and(eq(consentRecords.userId, auth.user.id), eq(consentRecords.purpose, 'analytics')))
    .orderBy(desc(consentRecords.createdAt))
    .limit(1);
  if (latest?.state !== 'granted') {
    res.json({ accepted: 0, dropped: events.length });
    return;
  }
  const day = dayBucket(new Date());
  await db.insert(usageEvents).values(events.map((e) => ({ userId: auth.user.id, name: storedName(e), day })));
  res.json({ accepted: events.length, dropped: 0 });
}

export function analyticsRouter(): Router {
  const router = Router();
  router.use((_req, res, next) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: 'database_not_configured' });
      return;
    }
    next();
  });
  router.post('/events', eventsHandler);
  return router;
}
