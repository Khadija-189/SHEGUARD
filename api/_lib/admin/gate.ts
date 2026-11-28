import type { Request, Response } from 'express';
import { getApiDb, type Db } from '../db.ts';
import { guardStateChanging } from '../auth/guard.ts';
import { requireRole } from '../session.ts';

export interface AdminContext {
  db: Db;
  actorId: string;
}

/**
 * Server-side Role check for admin routes. Sends 401 (no session) or 403 (wrong role) and returns null,
 * otherwise returns the db and acting user id. `roles` defaults to admin only.
 */
export async function adminRead(req: Request, res: Response, roles: string[] = ['admin']): Promise<AdminContext | null> {
  const db = await getApiDb();
  const auth = await requireRole(req, roles, { db });
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return null;
  }
  return { db, actorId: auth.user.id };
}

/** Admin write gate: CSRF + rate limit first (cheap), then the Role check. */
export async function adminWrite(req: Request, res: Response, roles: string[] = ['admin']): Promise<AdminContext | null> {
  if (!(await guardStateChanging(req, res, 'default'))) return null;
  return adminRead(req, res, roles);
}

export function invalidRequest(res: Response, fields?: Record<string, string>): void {
  res.status(400).json({ error: 'invalid_request', ...(fields ? { fields } : {}) });
}
