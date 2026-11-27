import type { Request, Response } from 'express';
import { getApiDb } from '../db.ts';
import { requireSession } from '../session.ts';

/** GET /api/auth/me: the current user, or 401. */
export async function meHandler(req: Request, res: Response): Promise<void> {
  const auth = await requireSession(req, { db: await getApiDb() });
  res.setHeader('Cache-Control', 'no-store');
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  const { id, email, role, emailVerifiedAt } = auth.user;
  res.json({ user: { id, email, role, emailVerified: Boolean(emailVerifiedAt) } });
}
