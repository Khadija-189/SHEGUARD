import type { Request, Response } from 'express';
import { users } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { hashPassword } from '../crypto.js';
import { issueCsrfToken } from '../csrf.js';
import { getApiDb } from '../db.js';
import { createSession, isProduction } from '../session.js';
import { parseBody, signupSchema } from '../validation/index.js';
import { appendCookie, guardStateChanging } from './guard.js';

function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err; e && typeof e === 'object'; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === '23505') return true;
  }
  return false;
}

/**
 * POST /api/auth/signup. The response is identical whether or not the email already exists
 * (no user enumeration); only a new account receives session + CSRF cookies.
 */
export async function signupHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'signup'))) return;
  const parsed = parseBody(signupSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const { email, password, displayName } = parsed.data;
  const db = await getApiDb();
  // Hash first in every case so existing and new emails take comparable time.
  const passwordHash = await hashPassword(password);
  let userId: string | undefined;
  try {
    const rows = await db
      .insert(users)
      .values({ email, passwordHash, displayName: displayName ?? null })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
    userId = rows[0]?.id;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
  if (userId) {
    await writeAuditLog(userId, 'auth.signup', 'user', userId, { result: 'success' }, db);
    await createSession(res, userId, { db });
    appendCookie(res, issueCsrfToken({ secure: isProduction() }).setCookie);
  } else {
    await writeAuditLog(null, 'auth.signup', 'user', null, { result: 'failure', reason: 'duplicate' }, db);
  }
  res.status(201).json({ ok: true });
}
