import type { Request, Response } from 'express';
import { asc } from 'drizzle-orm';
import { resources } from '../../../db/schema.ts';
import { toResourceView } from '../resources/index.ts';
import { adminRead } from './gate.ts';

/**
 * GET /api/admin/resources: every directory entry with its verification status and counts.
 * Create, update, delete and verify stay on /api/resources (admin only there); logic is not duplicated.
 */
export async function adminResourcesHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminRead(req, res);
  if (!ctx) return;
  const rows = await ctx.db.select().from(resources).orderBy(asc(resources.category), asc(resources.name));
  const views = rows.map(toResourceView);
  const unverified = views.filter((v) => v.verificationStatus === 'unverified').length;
  res.json({
    resources: views,
    counts: { total: views.length, verified: views.length - unverified, unverified },
    manage: '/api/resources',
  });
}
