import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { migrateFromEnv } from '../../../db/migrate.js';

/**
 * POST /api/admin/migrate: applies pending migrations from inside the deployment, for databases whose
 * connection string is a sensitive Vercel variable that cannot be read from a laptop. Disabled (404)
 * unless MIGRATION_SECRET is set; remove the variable again after use. Answers only with migration tags.
 */
export async function migrateHandler(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.MIGRATION_SECRET?.trim();
  if (!secret || secret.length < 32) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const given = Buffer.from(String(req.headers.authorization ?? ''));
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  try {
    res.json({ applied: await migrateFromEnv() });
  } catch {
    res.status(500).json({ error: 'migration_failed' });
  }
}
