import { Router, type Request, type Response } from 'express';
import { createRoutingProvider, type RoutingProfile, type RoutingProvider } from '../providers/routing.ts';
import { getClientIp } from '../rateLimit.ts';

const LIMIT = 30;
const WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

/** In-memory per-IP limiter: the route needs no database and stores nothing. */
function allow(ip: string, now = Date.now()): number {
  if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  const e = hits.get(ip);
  if (!e || e.resetAt <= now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return 0;
  }
  e.count += 1;
  return e.count > LIMIT ? Math.ceil((e.resetAt - now) / 1000) : 0;
}
export function resetRoutingRateLimit(): void {
  hits.clear();
}

function coord(v: unknown): { lat: number; lng: number } | null {
  if (!v || typeof v !== 'object') return null;
  const { lat, lng } = v as { lat?: unknown; lng?: unknown };
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function validateRouteBody(body: unknown):
  | { ok: true; from: { lat: number; lng: number }; to: { lat: number; lng: number }; profile: RoutingProfile }
  | { ok: false } {
  const b = (body ?? {}) as { from?: unknown; to?: unknown; profile?: unknown };
  const from = coord(b.from);
  const to = coord(b.to);
  const profile = b.profile === undefined ? 'foot' : b.profile;
  if (!from || !to || (profile !== 'foot' && profile !== 'car')) return { ok: false };
  return { ok: true, from, to, profile };
}

/** POST /api/routing/route. No session, nothing stored, coordinates never logged. */
export function routingRouter(getProvider: () => RoutingProvider = () => createRoutingProvider()): Router {
  const router = Router();
  router.post('/route', async (req: Request, res: Response) => {
    const wait = allow(getClientIp(req));
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    const v = validateRouteBody(req.body);
    if (!v.ok) {
      res.status(400).json({ error: 'invalid_payload' });
      return;
    }
    const result = await getProvider().route({ from: v.from, to: v.to, profile: v.profile });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result);
  });
  return router;
}
