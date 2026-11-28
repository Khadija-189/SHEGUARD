import type { Request, Response } from 'express';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { featureFlags } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { parseBody } from '../validation/index.ts';
import { adminRead, adminWrite, invalidRequest } from './gate.ts';

const keySchema = z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/, 'invalid_format');
const putBody = z
  .object({ enabled: z.boolean('invalid_type'), description: z.string('invalid_type').trim().max(200, 'too_long').optional() })
  .strict();

const view = (r: typeof featureFlags.$inferSelect) => ({ key: r.key, enabled: r.enabled, description: r.description });

export async function listFlagsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminRead(req, res);
  if (!ctx) return;
  const rows = await ctx.db.select().from(featureFlags).orderBy(asc(featureFlags.key));
  res.json({ flags: rows.map(view) });
}

/** PUT /flags/:key creates the flag or updates it. */
export async function putFlagHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res);
  if (!ctx) return;
  const key = keySchema.safeParse(req.params.key);
  if (!key.success) return invalidRequest(res, { key: 'invalid_format' });
  const parsed = parseBody(putBody, req.body);
  if (!parsed.ok) return invalidRequest(res, parsed.errors);
  const [existing] = await ctx.db.select().from(featureFlags).where(eq(featureFlags.key, key.data));
  const values = { enabled: parsed.data.enabled, ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}) };
  const [row] = existing
    ? await ctx.db.update(featureFlags).set(values).where(eq(featureFlags.key, key.data)).returning()
    : await ctx.db.insert(featureFlags).values({ key: key.data, ...values }).returning();
  await writeAuditLog(
    ctx.actorId,
    existing ? 'admin.flag.update' : 'admin.flag.create',
    'feature_flag',
    key.data,
    { result: 'success', feature: key.data, status: parsed.data.enabled ? 'enabled' : 'disabled' },
    ctx.db,
  );
  res.status(existing ? 200 : 201).json({ flag: view(row!) });
}

export async function deleteFlagHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res);
  if (!ctx) return;
  const key = keySchema.safeParse(req.params.key);
  if (!key.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const rows = await ctx.db.delete(featureFlags).where(eq(featureFlags.key, key.data)).returning({ key: featureFlags.key });
  if (!rows.length) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  await writeAuditLog(ctx.actorId, 'admin.flag.delete', 'feature_flag', key.data, { result: 'success', feature: key.data }, ctx.db);
  res.json({ ok: true });
}
