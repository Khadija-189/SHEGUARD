import type { NextFunction, Request, Response } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { trustedContacts } from '../../db/schema.js';
import { isDatabaseConfigured, getApiDb, type Db } from './db.js';
import { guardStateChanging } from './auth/guard.js';
import { rateLimit, type RateLimitRoute } from './rateLimit.js';
import { requireSession, type SessionUser } from './session.js';
import { uuid } from './validation/index.js';

/** Router middleware: answers 503 database_not_configured when DATABASE_URL is unset. */
export function requireDatabase(_req: Request, res: Response, next: NextFunction): void {
  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'database_not_configured' });
    return;
  }
  next();
}

export interface AuthedContext {
  db: Db;
  user: SessionUser;
}

/**
 * Common pre-checks for user-owned resources. Writes: CSRF, then rate limit. Reads: session, then rate limit.
 * Always requires a valid session. Writes the error response and returns null when the request must stop.
 */
export async function authorize(
  req: Request,
  res: Response,
  opts: { write: boolean; route?: RateLimitRoute },
): Promise<AuthedContext | null> {
  const route = opts.route ?? 'default';
  res.setHeader('Cache-Control', 'no-store');
  if (opts.write && !(await guardStateChanging(req, res, route))) return null;
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return null;
  }
  if (!opts.write) {
    const limit = await rateLimit(req, route, db);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited' });
      return null;
    }
  }
  return { db, user: auth.user };
}

/** Returns the path id when it is a UUID; otherwise writes 404 (non-UUID ids cannot exist). */
export function idParam(req: Request, res: Response, name = 'id'): string | null {
  const parsed = uuid.safeParse(req.params[name]);
  if (!parsed.success) {
    notFound(res);
    return null;
  }
  return parsed.data;
}

export function notFound(res: Response): void {
  res.status(404).json({ error: 'not_found' });
}

export function invalid(res: Response, fields: Record<string, string>): void {
  res.status(400).json({ error: 'invalid_request', fields });
}

/** Distinct ids from `ids` that are all trusted contacts of `userId`; null when any is unknown or belongs to someone else. */
export async function resolveOwnContactIds(db: Db, userId: string, ids: string[]): Promise<string[] | null> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const rows = await db
    .select({ id: trustedContacts.id })
    .from(trustedContacts)
    .where(and(eq(trustedContacts.userId, userId), inArray(trustedContacts.id, unique)));
  return rows.length === unique.length ? unique : null;
}
