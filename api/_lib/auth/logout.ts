import type { Request, Response } from 'express';
import { writeAuditLog } from '../audit.js';
import { CSRF_COOKIE } from '../csrf.js';
import { getApiDb } from '../db.js';
import { isProduction, requireSession, revokeSession } from '../session.js';
import { appendCookie, guardStateChanging } from './guard.js';

/** POST /api/auth/logout. Revokes the current session and clears both cookies. Idempotent. */
export async function logoutHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'default'))) return;
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  await revokeSession(req, res, { db });
  appendCookie(res, `${CSRF_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${isProduction() ? '; Secure' : ''}`);
  if (auth.ok) await writeAuditLog(auth.user.id, 'auth.logout', 'session', auth.session.id, { result: 'success' }, db);
  res.json({ ok: true });
}
