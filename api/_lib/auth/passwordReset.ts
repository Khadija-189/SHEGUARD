import type { Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { emailVerificationTokens, passwordResetTokens, users } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { hashPassword } from '../crypto.js';
import { getApiDb } from '../db.js';
import { getEmailProvider } from '../providers/email.js';
import { hashToken, requireSession, revokeAllUserSessions } from '../session.js';
import { parseBody, passwordResetConfirmSchema, passwordResetRequestSchema, verifyEmailSchema } from '../validation/index.js';
import { guardStateChanging } from './guard.js';
import { deliverLink, issueToken } from './tokens.js';
const GENERIC_MESSAGE = 'If an account exists for this email and email delivery is available, a reset link will arrive shortly.';
/** POST /api/auth/request-reset. Same 200 response for every valid request, whatever the account state. */
export async function requestResetHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'passwordReset'))) return;
  const parsed = parseBody(passwordResetRequestSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const db = await getApiDb();
  const [user] = await db.select().from(users).where(eq(users.email, parsed.data.email)).limit(1);
  if (user && !user.suspendedAt) {
    const token = await issueToken('reset', user.id, db);
    const result = await deliverLink('reset', user.email, token);
    const reason = result.status === 'sent' ? undefined : result.status === 'failed' ? 'email_failed' : 'email_not_configured';
    await writeAuditLog(user.id, 'auth.password_reset_request', 'user', user.id, reason ? { result: 'failure', reason } : { result: 'success' }, db);
  } else {
    await writeAuditLog(null, 'auth.password_reset_request', 'user', null, { result: 'failure', reason: 'no_account' }, db);
  }
  res.json({ ok: true, message: GENERIC_MESSAGE });
}
/** POST /api/auth/reset. Consumes a valid single-use token, sets the new password, revokes all sessions. */
export async function resetHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'default'))) return;
  const parsed = parseBody(passwordResetConfirmSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const db = await getApiDb();
  const now = new Date();
  // Atomic single use: only one concurrent caller can flip used_at from NULL.
  const [row] = await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(passwordResetTokens.tokenHash, hashToken(parsed.data.token)),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now),
      ),
    )
    .returning({ userId: passwordResetTokens.userId });
  if (!row) {
    await writeAuditLog(null, 'auth.password_reset', 'user', null, { result: 'failure', reason: 'invalid_token' }, db);
    res.status(400).json({ error: 'invalid_token' });
    return;
  }
  const passwordHash = await hashPassword(parsed.data.password);
  await db.update(users).set({ passwordHash }).where(eq(users.id, row.userId));
  // Any other outstanding reset links are now useless.
  await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(and(eq(passwordResetTokens.userId, row.userId), isNull(passwordResetTokens.usedAt)));
  await revokeAllUserSessions(row.userId, { db });
  await writeAuditLog(row.userId, 'auth.password_reset', 'user', row.userId, { result: 'success' }, db);
  res.json({ ok: true });
}
/** POST /api/auth/request-verification. Authenticated; honest about whether an email could be sent. */
export async function requestVerificationHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'passwordReset'))) return;
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  if (auth.user.emailVerifiedAt) {
    res.json({ ok: true, alreadyVerified: true });
    return;
  }
  const token = await issueToken('verify', auth.user.id, db);
  const result = await deliverLink('verify', auth.user.email, token);
  await writeAuditLog(
    auth.user.id,
    'auth.verification_request',
    'user',
    auth.user.id,
    result.status === 'sent'
      ? { result: 'success' }
      : { result: 'failure', reason: result.status === 'failed' ? 'email_failed' : 'email_not_configured' },
    db,
  );
  if (result.status === 'not_configured' || !getEmailProvider().configured) {
    res.status(503).json({ error: 'email_not_configured' });
    return;
  }
  if (result.status === 'failed') {
    res.status(502).json({ error: 'email_send_failed' });
    return;
  }
  res.json({ ok: true, emailSent: true });
}
/** POST /api/auth/verify-email. Consumes a valid single-use token and sets users.email_verified_at. */
export async function verifyEmailHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'default'))) return;
  const parsed = parseBody(verifyEmailSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const db = await getApiDb();
  const now = new Date();
  const [row] = await db
    .update(emailVerificationTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(emailVerificationTokens.tokenHash, hashToken(parsed.data.token)),
        isNull(emailVerificationTokens.usedAt),
        gt(emailVerificationTokens.expiresAt, now),
      ),
    )
    .returning({ userId: emailVerificationTokens.userId });
  if (!row) {
    await writeAuditLog(null, 'auth.email_verify', 'user', null, { result: 'failure', reason: 'invalid_token' }, db);
    res.status(400).json({ error: 'invalid_token' });
    return;
  }
  await db.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, row.userId));
  await writeAuditLog(row.userId, 'auth.email_verify', 'user', row.userId, { result: 'success' }, db);
  res.json({ ok: true });
}
