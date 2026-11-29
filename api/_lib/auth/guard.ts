import type { Request, Response } from 'express';
import { checkCsrf } from '../csrf.js';
import { rateLimit, type RateLimitRoute } from '../rateLimit.js';

/**
 * Shared pre-checks for state-changing auth routes: CSRF first (cheap, no DB), then rate limit.
 * Writes the error response and returns false when the request must not proceed.
 */
export async function guardStateChanging(req: Request, res: Response, route: RateLimitRoute): Promise<boolean> {
  const csrf = checkCsrf(req);
  if (!csrf.ok) {
    res.status(403).json({ error: 'csrf_failed' });
    return false;
  }
  const limit = await rateLimit(req, route);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ error: 'rate_limited' });
    return false;
  }
  return true;
}

/** Appends a Set-Cookie header without clobbering cookies already queued on the response. */
export function appendCookie(res: Response, cookie: string): void {
  res.append('Set-Cookie', cookie);
}
