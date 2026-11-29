import { timingSafeEqual } from 'node:crypto';
import { randomToken, sha256Hex } from './crypto.js';

export const CSRF_COOKIE = 'sg_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const DEFAULT_SITE_URL = 'https://sheguard-phi.vercel.app';
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface CsrfRequest {
  method?: string | undefined;
  headers: Record<string, string | string[] | undefined>;
}

export type CsrfFailure = 'origin_missing' | 'origin_not_allowed' | 'token_missing' | 'token_mismatch';
export type CsrfResult = { ok: true } | { ok: false; reason: CsrfFailure };

export interface CsrfOptions {
  /** Overrides ALLOWED_ORIGINS + site URL. */
  allowedOrigins?: string[];
}

function header(req: CsrfRequest, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function normalizeOrigin(value: string): string | undefined {
  try {
    const u = new URL(value.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
    return u.origin;
  } catch {
    return undefined;
  }
}

/** ALLOWED_ORIGINS (comma-separated) plus the site URL (SITE_URL / VITE_SITE_URL / production default). */
export function getAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = [
    ...(env.ALLOWED_ORIGINS ?? '').split(','),
    env.SITE_URL || env.VITE_SITE_URL || DEFAULT_SITE_URL,
  ];
  const out = new Set<string>();
  for (const r of raw) {
    const o = r.trim() ? normalizeOrigin(r) : undefined;
    if (o) out.add(o);
  }
  return [...out];
}

function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

/** Constant-time string equality (digests make the compared buffers equal length). */
function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(sha256Hex(a), 'hex'), Buffer.from(sha256Hex(b), 'hex'));
}

/**
 * Creates a double-submit token. Send `setCookie` as a Set-Cookie header and return `token` to the
 * client (or let it read the cookie) so it can echo it in the `x-csrf-token` header.
 * The cookie is deliberately not HttpOnly so client JavaScript can read it.
 */
export function issueCsrfToken(opts: { secure?: boolean; maxAgeSeconds?: number } = {}): {
  token: string;
  setCookie: string;
} {
  const token = randomToken(32);
  const attrs = [`${CSRF_COOKIE}=${token}`, 'Path=/', 'SameSite=Lax', `Max-Age=${opts.maxAgeSeconds ?? 86400}`];
  if (opts.secure ?? true) attrs.push('Secure');
  return { token, setCookie: attrs.join('; ') };
}

/**
 * Validates a request. Safe methods pass. For POST/PUT/PATCH/DELETE both checks must pass:
 * the Origin (or, when absent, Referer) must be in the allowlist, and the `x-csrf-token` header
 * must equal the `sg_csrf` cookie. On failure respond `403 { error: 'csrf_failed' }`.
 */
export function checkCsrf(req: CsrfRequest, opts: CsrfOptions = {}): CsrfResult {
  if (!STATE_CHANGING.has((req.method ?? 'GET').toUpperCase())) return { ok: true };

  const allowed = (opts.allowedOrigins ?? getAllowedOrigins())
    .map(normalizeOrigin)
    .filter((o): o is string => Boolean(o));
  const originHeader = header(req, 'origin');
  const source = originHeader && originHeader !== 'null' ? originHeader : header(req, 'referer');
  if (!source) return { ok: false, reason: 'origin_missing' };
  const origin = normalizeOrigin(source);
  if (!origin || !allowed.includes(origin)) return { ok: false, reason: 'origin_not_allowed' };

  const fromHeader = header(req, CSRF_HEADER);
  const fromCookie = parseCookie(header(req, 'cookie'), CSRF_COOKIE);
  if (!fromHeader || !fromCookie) return { ok: false, reason: 'token_missing' };
  if (!safeEqual(fromHeader, fromCookie)) return { ok: false, reason: 'token_mismatch' };
  return { ok: true };
}
