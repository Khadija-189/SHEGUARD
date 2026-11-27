import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { users } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { hashPassword, verifyPassword } from '../crypto.ts';
import { issueCsrfToken } from '../csrf.ts';
import { getApiDb } from '../db.ts';
import { createSession, isProduction } from '../session.ts';
import { loginSchema, parseBody } from '../validation/index.ts';
import { appendCookie, guardStateChanging } from './guard.ts';

let dummyHash: Promise<string> | undefined;
/** Verified against when the user does not exist so both failure paths cost one Argon2 verify. */
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword('sheguard-dummy-password-for-timing');
  return dummyHash;
}

/** POST /api/auth/login. Every failure is `401 {error:'invalid_credentials'}`. */
export async function loginHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'login'))) return;
  const parsed = parseBody(loginSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const { email, password } = parsed.data;
  const db = await getApiDb();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const valid = await verifyPassword(user ? user.passwordHash : await getDummyHash(), password);
  if (!user || !valid || user.suspendedAt) {
    const reason = !user ? 'unknown_user' : !valid ? 'bad_password' : 'suspended';
    await writeAuditLog(user?.id ?? null, 'auth.login', 'user', user?.id ?? null, { result: 'failure', reason }, db);
    res.status(401).json({ error: 'invalid_credentials' });
    return;
  }
  await createSession(res, user.id, { db });
  appendCookie(res, issueCsrfToken({ secure: isProduction() }).setCookie);
  await writeAuditLog(user.id, 'auth.login', 'user', user.id, { result: 'success' }, db);
  res.json({ user: { id: user.id, email: user.email, role: user.role, emailVerified: Boolean(user.emailVerifiedAt) } });
}
