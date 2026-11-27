import { and, eq, lt } from 'drizzle-orm';
import { sessions, users } from '../../db/schema.ts';
import { randomToken, sha256Hex } from './crypto.ts';
import { getApiDb, type Db } from './db.ts';

/** Name of the session cookie (Requirement 6). */
export const SESSION_COOKIE = 'sg_session';
/** Sliding idle timeout: the session expires this long after its last use. */
export const IDLE_TTL_MS = 2 * 60 * 60 * 1000;
/** Absolute lifetime measured from creation; never extended. */
export const ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Only refresh expires_at in the DB when it would move by more than this (avoids a write per request). */
const TOUCH_THRESHOLD_MS = 60 * 1000;

/** Minimal request shape satisfied by Node IncomingMessage, Express and Vercel requests. */
export interface SessionRequest {
  headers: Record<string, string | string[] | undefined>;
}
/** Minimal response shape satisfied by Node ServerResponse, Express and Vercel responses. */
export interface SessionResponse {
  getHeader?(name: string): number | string | string[] | undefined;
  setHeader(name: string, value: string | string[]): unknown;
}

export interface SessionUser {
  id: string;
  email: string;
  role: string;
  emailVerifiedAt: Date | null;
}

export interface SessionInfo {
  id: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
}

export type AuthResult =
  | { ok: true; user: SessionUser; session: SessionInfo }
  | { ok: false; status: 401 | 403; body: { error: 'unauthenticated' | 'forbidden' } };

export interface SessionOptions {
  db?: Db;
  now?: Date;
}

const UNAUTH: AuthResult = { ok: false, status: 401, body: { error: 'unauthenticated' } };

export function hashToken(token: string): string {
  return sha256Hex(token);
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/** Builds a Set-Cookie value: HttpOnly, SameSite=Lax, Path=/, Secure in production. */
export function serializeSessionCookie(token: string, maxAgeSeconds: number): string {
  const parts = [`${SESSION_COOKIE}=${token}`, 'Path=/', `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`, 'HttpOnly', 'SameSite=Lax'];
  if (isProduction()) parts.push('Secure');
  return parts.join('; ');
}

function appendSetCookie(res: SessionResponse, cookie: string): void {
  const existing = res.getHeader?.('Set-Cookie');
  if (existing === undefined) res.setHeader('Set-Cookie', cookie);
  else res.setHeader('Set-Cookie', [...(Array.isArray(existing) ? existing : [String(existing)]), cookie]);
}

/** Reads the raw session token from the Cookie header, or undefined. */
export function readSessionToken(req: SessionRequest): string | undefined {
  const raw = req.headers.cookie;
  const header = Array.isArray(raw) ? raw.join('; ') : raw;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === SESSION_COOKIE) {
      const value = part.slice(idx + 1).trim();
      return value || undefined;
    }
  }
  return undefined;
}

/**
 * Creates a session for `userId`, stores only the SHA-256 hash of the random token, and sets the cookie.
 * Returns the raw token (only ever sent to the client in the cookie).
 */
export async function createSession(res: SessionResponse, userId: string, opts: SessionOptions = {}): Promise<{ token: string; expiresAt: Date }> {
  const db = opts.db ?? (await getApiDb());
  const now = opts.now ?? new Date();
  const token = randomToken(32);
  const expiresAt = new Date(now.getTime() + IDLE_TTL_MS);
  await db.insert(sessions).values({ userId, tokenHash: hashToken(token), expiresAt, createdAt: now });
  appendSetCookie(res, serializeSessionCookie(token, ABSOLUTE_TTL_MS / 1000));
  return { token, expiresAt };
}

/**
 * Resolves the session from the request cookie. Enforces idle expiry (expires_at, slid forward on use)
 * and absolute expiry (created_at + ABSOLUTE_TTL_MS). Suspended users are rejected.
 */
export async function requireSession(req: SessionRequest, opts: SessionOptions = {}): Promise<AuthResult> {
  const token = readSessionToken(req);
  if (!token) return UNAUTH;
  const db = opts.db ?? (await getApiDb());
  const now = opts.now ?? new Date();
  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: sessions.userId,
      expiresAt: sessions.expiresAt,
      createdAt: sessions.createdAt,
      email: users.email,
      role: users.role,
      emailVerifiedAt: users.emailVerifiedAt,
      suspendedAt: users.suspendedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .limit(1);
  const row = rows[0];
  if (!row) return UNAUTH;
  const absoluteEnd = row.createdAt.getTime() + ABSOLUTE_TTL_MS;
  if (row.expiresAt.getTime() <= now.getTime() || absoluteEnd <= now.getTime() || row.suspendedAt) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return UNAUTH;
  }
  let expiresAt = row.expiresAt;
  const slid = new Date(Math.min(now.getTime() + IDLE_TTL_MS, absoluteEnd));
  if (slid.getTime() - row.expiresAt.getTime() > TOUCH_THRESHOLD_MS) {
    await db.update(sessions).set({ expiresAt: slid }).where(eq(sessions.id, row.sessionId));
    expiresAt = slid;
  }
  return {
    ok: true,
    user: { id: row.userId, email: row.email, role: row.role, emailVerifiedAt: row.emailVerifiedAt },
    session: { id: row.sessionId, userId: row.userId, expiresAt, createdAt: row.createdAt },
  };
}

/** Like requireSession, but also requires the user's role to be one of `roles` (else 403). */
export async function requireRole(req: SessionRequest, roles: string | string[], opts: SessionOptions = {}): Promise<AuthResult> {
  const result = await requireSession(req, opts);
  if (!result.ok) return result;
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!allowed.includes(result.user.role)) return { ok: false, status: 403, body: { error: 'forbidden' } };
  return result;
}

/** Rotates the session token (e.g. after login/privilege change): old token stops working, new cookie is set. */
export async function rotateSession(req: SessionRequest, res: SessionResponse, opts: SessionOptions = {}): Promise<AuthResult> {
  const auth = await requireSession(req, opts);
  if (!auth.ok) return auth;
  const db = opts.db ?? (await getApiDb());
  await db.delete(sessions).where(eq(sessions.id, auth.session.id));
  const { expiresAt } = await createSession(res, auth.user.id, { ...opts, db });
  return { ok: true, user: auth.user, session: { ...auth.session, expiresAt } };
}

/** Revokes the current session (logout) and clears the cookie. Idempotent. */
export async function revokeSession(req: SessionRequest, res: SessionResponse, opts: SessionOptions = {}): Promise<void> {
  const token = readSessionToken(req);
  if (token) {
    const db = opts.db ?? (await getApiDb());
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
  appendSetCookie(res, serializeSessionCookie('', 0));
}

/** Revokes every session of a user (password reset, suspension). */
export async function revokeAllUserSessions(userId: string, opts: SessionOptions = {}): Promise<void> {
  const db = opts.db ?? (await getApiDb());
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

/** Sweep job: deletes expired sessions. */
export async function deleteExpiredSessions(opts: SessionOptions = {}): Promise<void> {
  const db = opts.db ?? (await getApiDb());
  await db.delete(sessions).where(and(lt(sessions.expiresAt, opts.now ?? new Date())));
}
