import { sql } from 'drizzle-orm';
import { getApiDb, type Db } from './db.js';
import { sha256Hex } from './crypto.js';

/** Minimal request shape (Node IncomingMessage, Express and Vercel requests all satisfy it). */
export interface RateLimitRequest {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | undefined } | null;
}

export interface RateLimitPreset {
  /** Bucket capacity: the burst size, and the number of requests allowed in `windowSeconds`. */
  limit: number;
  windowSeconds: number;
}

export type RateLimitRoute = 'login' | 'signup' | 'passwordReset' | 'chat' | 'sos' | 'import' | 'vision' | 'contact' | 'supportTicket' | 'guardianPublic' | 'default';

export const RATE_LIMIT_PRESETS: Readonly<Record<RateLimitRoute, RateLimitPreset>> = {
  login: { limit: 5, windowSeconds: 60 },
  signup: { limit: 3, windowSeconds: 3600 },
  passwordReset: { limit: 3, windowSeconds: 3600 },
  chat: { limit: 20, windowSeconds: 60 },
  sos: { limit: 10, windowSeconds: 60 },
  import: { limit: 10, windowSeconds: 3600 },
  vision: { limit: 6, windowSeconds: 60 },
  contact: { limit: 3, windowSeconds: 3600 },
  supportTicket: { limit: 5, windowSeconds: 3600 },
  guardianPublic: { limit: 20, windowSeconds: 60 },
  default: { limit: 60, windowSeconds: 60 },
};

export interface RateLimitResult {
  allowed: boolean;
  /** Whole requests still available after this one. */
  remaining: number;
  /** 0 when allowed; otherwise seconds until one request is available (use for `Retry-After`). */
  retryAfterSeconds: number;
}

function firstHeader(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Client IP: first hop of x-forwarded-for, else x-real-ip, else the socket address. */
export function getClientIp(req: RateLimitRequest): string {
  const xff = firstHeader(req.headers['x-forwarded-for']);
  const hop = xff?.split(',')[0]?.trim();
  if (hop) return hop;
  const real = firstHeader(req.headers['x-real-ip'])?.trim();
  if (real) return real;
  return req.socket?.remoteAddress || 'unknown';
}

/** Stable storage key: the raw identifier never reaches the database. */
export function rateLimitKey(route: string, clientId: string): string {
  return sha256Hex(`rl:v1:${route}:${clientId}`);
}

type Row = { tokens: number | string; allowed: boolean };

function rowsOf(result: unknown): Row[] {
  if (Array.isArray(result)) return result as Row[];
  return ((result as { rows?: Row[] }).rows ?? []) as Row[];
}

/**
 * Atomically consumes one token. Refill, check and decrement happen in a single
 * INSERT ... ON CONFLICT DO UPDATE statement; Postgres row locking serializes concurrent callers,
 * so the limit cannot be exceeded.
 */
export async function consume(
  route: string,
  clientId: string,
  preset: RateLimitPreset = RATE_LIMIT_PRESETS.default,
  db?: Db,
): Promise<RateLimitResult> {
  const { limit, windowSeconds } = preset;
  if (!(limit >= 1) || !(windowSeconds > 0)) throw new RangeError('invalid rate limit preset');
  const refillPerSecond = limit / windowSeconds;
  const key = rateLimitKey(route, clientId);
  const conn = db ?? (await getApiDb());

  // Tokens available after refilling the old row up to `limit`.
  const refilled = sql`LEAST(${limit}::double precision, rate_limits.tokens + GREATEST(0, EXTRACT(EPOCH FROM (clock_timestamp() - rate_limits.updated_at))) * ${refillPerSecond}::double precision)`;

  const result = await conn.execute(sql`
    INSERT INTO rate_limits (key_hash, tokens, allowed, updated_at)
    VALUES (${key}, ${limit}::double precision - 1, true, clock_timestamp())
    ON CONFLICT (key_hash) DO UPDATE SET
      tokens = CASE WHEN ${refilled} >= 1 THEN ${refilled} - 1 ELSE ${refilled} END,
      allowed = (${refilled} >= 1),
      updated_at = clock_timestamp()
    RETURNING tokens, allowed
  `);
  const row = rowsOf(result)[0];
  if (!row) throw new Error('rate limiter returned no row');
  const tokens = Number(row.tokens);
  if (row.allowed) {
    return { allowed: true, remaining: Math.max(0, Math.floor(tokens + 1e-9)), retryAfterSeconds: 0 };
  }
  return {
    allowed: false,
    remaining: 0,
    retryAfterSeconds: Math.max(1, Math.ceil((1 - tokens) / refillPerSecond)),
  };
}

/** Rate-limits a request by client IP and route using the named preset. */
export async function rateLimit(
  req: RateLimitRequest,
  route: RateLimitRoute,
  db?: Db,
): Promise<RateLimitResult> {
  return consume(route, getClientIp(req), RATE_LIMIT_PRESETS[route], db);
}

/** Deletes buckets untouched for `olderThanSeconds` (they have fully refilled). Returns nothing. */
export async function pruneRateLimits(olderThanSeconds = 86400, db?: Db): Promise<void> {
  const conn = db ?? (await getApiDb());
  await conn.execute(
    sql`DELETE FROM rate_limits WHERE updated_at < clock_timestamp() - (${olderThanSeconds}::double precision * interval '1 second')`,
  );
}
