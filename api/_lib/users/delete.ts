import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { verifyPassword } from '../crypto.ts';
import { getApiDb } from '../db.ts';
import { guardStateChanging } from '../auth/guard.ts';
import { blobKeysForUser, deleteBlobs } from '../incidents/attachments.ts';
import { requireSession, serializeSessionCookie } from '../session.ts';
import { parseBody } from '../validation/index.ts';

const deleteSchema = z.object({ password: z.string('invalid_type').min(1, 'required').max(128, 'too_long') }).strict();

/**
 * POST /api/users/delete. Requires session, CSRF and the current password. All user-owned rows go via
 * ON DELETE CASCADE (sessions, contacts, conversations, messages, memory, cycles, events, journeys,
 * incidents, attachments, consents, ...); support tickets and audit rows are detached (user_id/actor_id
 * set null). Stored attachment files are deleted from blob storage first (best effort; the failure count is audited).
 */
export async function deleteAccountHandler(req: Request, res: Response): Promise<void> {
  if (!(await guardStateChanging(req, res, 'default'))) return;
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  const parsed = parseBody(deleteSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const userId = auth.user.id;
  const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId));
  if (!row || !(await verifyPassword(row.hash, parsed.data.password))) {
    await writeAuditLog(userId, 'user.delete', 'user', userId, { result: 'failure', reason: 'bad_password' }, db);
    res.status(403).json({ error: 'invalid_password' });
    return;
  }
  const blobsFailed = await deleteBlobs(await blobKeysForUser(db, userId));
  await db.transaction(async (tx) => {
    await tx.delete(users).where(eq(users.id, userId));
  });
  // Content-free record: no actor link (the user no longer exists), only the opaque id and result.
  await writeAuditLog(null, 'user.delete', 'user', userId, { result: 'success', count: blobsFailed }, db);
  res.append('Set-Cookie', serializeSessionCookie('', 0));
  res.json({ ok: true });
}
