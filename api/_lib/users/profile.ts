import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { authorize, invalid } from '../ownedRoute.js';
import { normalizePhone } from '../../../src/shared/phone.js';
import { displayNameField, parseBody } from '../validation/index.js';

/** Blank clears the phone; otherwise it is normalised to E.164 (see src/shared/phone.ts). */
const phoneOrBlank = z
  .string('invalid_type')
  .transform((v) => (v.trim() === '' ? '' : (normalizePhone(v) ?? 'invalid')))
  .pipe(z.string().refine((v) => v !== 'invalid', 'invalid_phone'))
  .transform((v) => (v === '' ? null : v));
export const profileSchema = z
  .object({ displayName: displayNameField.optional(), phone: phoneOrBlank.optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');

/** GET /api/users/profile */
export async function getProfileHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const [row] = await ctx.db.select({ displayName: users.displayName, phone: users.phone }).from(users).where(eq(users.id, ctx.user.id));
  res.json({ displayName: row?.displayName ?? null, phone: row?.phone ?? null });
}

/** PATCH /api/users/profile: the name used in SOS alerts and the optional phone guardians may call. */
export async function updateProfileHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const parsed = parseBody(profileSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const patch: Partial<typeof users.$inferInsert> = {};
  if (parsed.data.displayName !== undefined) patch.displayName = parsed.data.displayName;
  if (parsed.data.phone !== undefined) patch.phone = parsed.data.phone;
  const [row] = await ctx.db
    .update(users)
    .set(patch)
    .where(eq(users.id, ctx.user.id))
    .returning({ displayName: users.displayName, phone: users.phone });
  await writeAuditLog(ctx.user.id, 'user.profile', 'user', ctx.user.id, {}, ctx.db);
  res.json({ displayName: row?.displayName ?? null, phone: row?.phone ?? null });
}
