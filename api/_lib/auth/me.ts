import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { users } from '../../../db/schema.js';
import { getApiDb } from '../db.js';
import { requireSession } from '../session.js';

/** GET /api/auth/me: the current user, or 401. */
export async function meHandler(req: Request, res: Response): Promise<void> {
  const auth = await requireSession(req, { db: await getApiDb() });
  res.setHeader('Cache-Control', 'no-store');
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  const { id, email, role, emailVerifiedAt } = auth.user;
  const [row] = await (await getApiDb()).select({ displayName: users.displayName, phone: users.phone }).from(users).where(eq(users.id, id));
  res.json({ user: { id, email, role, emailVerified: Boolean(emailVerifiedAt), displayName: row?.displayName ?? null, phone: row?.phone ?? null } });
}
