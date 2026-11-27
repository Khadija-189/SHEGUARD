// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { auditLogs, sessions, users } from '../../db/schema.ts';
import { getApiDb, type Db } from './db.ts';
import {
  ABSOLUTE_TTL_MS,
  IDLE_TTL_MS,
  createSession,
  hashToken,
  requireRole,
  requireSession,
  revokeSession,
  rotateSession,
  serializeSessionCookie,
} from './session.ts';
import { sanitizeAuditMetadata, writeAuditLog } from './audit.ts';

let db: Db;
let userId: string;
let adminId: string;

function fakeRes() {
  const headers: Record<string, string | string[]> = {};
  return {
    headers,
    getHeader: (n: string) => headers[n],
    setHeader: (n: string, v: string | string[]) => {
      headers[n] = v;
    },
  };
}
function reqWith(res: ReturnType<typeof fakeRes>) {
  const sc = res.headers['Set-Cookie'];
  const last = Array.isArray(sc) ? sc[sc.length - 1] : sc;
  return { headers: { cookie: last!.split(';')[0] } };
}

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  db = await getApiDb();
  const [u] = await db.insert(users).values({ email: 'u@example.com', passwordHash: 'x' }).returning();
  const [a] = await db.insert(users).values({ email: 'a@example.com', passwordHash: 'x', role: 'admin' }).returning();
  userId = u!.id;
  adminId = a!.id;
}, 120000);

describe('session', () => {
  it('sets a hardened cookie and stores only the token hash', async () => {
    const res = fakeRes();
    const { token } = await createSession(res, userId, { db });
    const cookie = res.headers['Set-Cookie'] as string;
    expect(cookie).toContain(`sg_session=${token}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    const rows = await db.select().from(sessions).where(eq(sessions.userId, userId));
    expect(rows.some((r) => r.tokenHash === hashToken(token))).toBe(true);
    expect(rows.some((r) => r.tokenHash === token)).toBe(false);
    const auth = await requireSession(reqWith(res), { db });
    expect(auth.ok && auth.user.id).toBe(userId);
  });

  it('adds Secure in production only', () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    expect(serializeSessionCookie('t', 10)).toContain('Secure');
    process.env.NODE_ENV = 'test';
    expect(serializeSessionCookie('t', 10)).not.toContain('Secure');
    process.env.NODE_ENV = prev;
  });

  it('returns 401 for missing, unknown, idle-expired and absolute-expired sessions', async () => {
    expect(await requireSession({ headers: {} }, { db })).toMatchObject({ ok: false, status: 401 });
    expect(await requireSession({ headers: { cookie: 'sg_session=nope' } }, { db })).toMatchObject({ ok: false, status: 401 });
    const res = fakeRes();
    await createSession(res, userId, { db });
    const later = new Date(Date.now() + IDLE_TTL_MS + 1000);
    expect(await requireSession(reqWith(res), { db, now: later })).toMatchObject({ ok: false, status: 401 });
    const res2 = fakeRes();
    await createSession(res2, userId, { db });
    // slide idle window repeatedly; absolute cap still applies
    const far = new Date(Date.now() + ABSOLUTE_TTL_MS + 1000);
    expect(await requireSession(reqWith(res2), { db, now: far })).toMatchObject({ ok: false, status: 401 });
  });

  it('slides the idle expiry on use', async () => {
    const res = fakeRes();
    await createSession(res, userId, { db });
    const t = new Date(Date.now() + IDLE_TTL_MS / 2);
    const auth = await requireSession(reqWith(res), { db, now: t });
    expect(auth.ok && auth.session.expiresAt.getTime()).toBeGreaterThan(Date.now() + IDLE_TTL_MS / 2);
  });

  it('rotates and revokes', async () => {
    const res = fakeRes();
    await createSession(res, userId, { db });
    const oldReq = reqWith(res);
    const res2 = fakeRes();
    expect((await rotateSession(oldReq, res2, { db })).ok).toBe(true);
    expect(await requireSession(oldReq, { db })).toMatchObject({ ok: false });
    const newReq = reqWith(res2);
    expect((await requireSession(newReq, { db })).ok).toBe(true);
    const res3 = fakeRes();
    await revokeSession(newReq, res3, { db });
    expect(res3.headers['Set-Cookie']).toContain('Max-Age=0');
    expect(await requireSession(newReq, { db })).toMatchObject({ ok: false });
  });

  it('requireRole returns 403 for wrong role and passes for admin', async () => {
    const ru = fakeRes();
    await createSession(ru, userId, { db });
    expect(await requireRole(reqWith(ru), 'admin', { db })).toMatchObject({ ok: false, status: 403 });
    const ra = fakeRes();
    await createSession(ra, adminId, { db });
    expect((await requireRole(reqWith(ra), 'admin', { db })).ok).toBe(true);
  });
});

describe('audit', () => {
  it('drops non-allowlisted and unsafe metadata', () => {
    const safe = sanitizeAuditMetadata({
      reason: 'bad_password',
      count: 3,
      email: 'a@b.com',
      password: 'hunter2',
      token: 'abc',
      lat: 12.3,
      code: 'user@example.com',
      message: 'hello there',
    });
    expect(safe).toEqual({ reason: 'bad_password', count: 3 });
  });

  it('writes a row without PII', async () => {
    const ok = await writeAuditLog(userId, 'auth.login', 'user', userId, { reason: 'ok_login', email: 'u@example.com', result: 'failure' }, db);
    expect(ok).toBe(true);
    const rows = await db.select().from(auditLogs).where(eq(auditLogs.actorId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.result).toBe('failure');
    expect(rows[0]!.metadata).toEqual({ reason: 'ok_login' });
    expect(JSON.stringify(rows[0])).not.toContain('u@example.com');
  });
});
