import { randomInt, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { and, asc, eq, sql } from 'drizzle-orm';
import { contactVerificationCodes, trustedContacts } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { sha256Hex } from '../crypto.ts';
import { getApiDb, type Db } from '../db.ts';
import { guardStateChanging } from '../auth/guard.ts';
import { getPlanLimits } from '../plans/usage.ts';
import { rateLimit } from '../rateLimit.ts';
import { requireSession } from '../session.ts';
import {
  contactCreateSchema,
  contactUpdateSchema,
  contactVerifyConfirmSchema,
  contactVerifyRequestSchema,
  parseBody,
  uuid,
} from '../validation/index.ts';
import { getVerificationSender } from './sender.ts';

export const MAX_CONTACTS = 25;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 30 * 1000;

type ContactRow = typeof trustedContacts.$inferSelect;

function view(c: ContactRow) {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    isPrimary: c.isPrimary,
    notifySos: c.notifySos,
    notifyJourney: c.notifyJourney,
    notifyCheckin: c.notifyCheckin,
    verificationState: c.verificationState,
    disabled: c.disabled,
    createdAt: c.createdAt.toISOString(),
  };
}

type Ctx = { db: Db; userId: string };

/** Session check (and, for writes, CSRF + rate limit first). Writes the error response and returns null on failure. */
async function authorize(req: Request, res: Response, write: boolean): Promise<Ctx | null> {
  if (write && !(await guardStateChanging(req, res, 'default'))) return null;
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  res.setHeader('Cache-Control', 'no-store');
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return null;
  }
  if (!write) {
    const limit = await rateLimit(req, 'default', db);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited' });
      return null;
    }
  }
  return { db, userId: auth.user.id };
}

function badRequest(res: Response, fields: Record<string, string>): void {
  res.status(400).json({ error: 'invalid_request', fields });
}

/** Resource ids that are not UUIDs cannot exist, so they are "not found" rather than a validation error. */
function parseId(req: Request): string | null {
  const r = uuid.safeParse(req.params.id);
  return r.success ? r.data : null;
}

const notFound = (res: Response) => res.status(404).json({ error: 'not_found' });

async function findOwned(ctx: Ctx, id: string): Promise<ContactRow | undefined> {
  const [row] = await ctx.db
    .select()
    .from(trustedContacts)
    .where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, ctx.userId)));
  return row;
}

function isUniqueViolation(err: unknown): boolean {
  let e: unknown = err;
  for (let i = 0; i < 3 && e; i++) {
    if ((e as { code?: string }).code === '23505') return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

export async function listContactsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, false);
  if (!ctx) return;
  const rows = await ctx.db
    .select()
    .from(trustedContacts)
    .where(eq(trustedContacts.userId, ctx.userId))
    .orderBy(asc(trustedContacts.createdAt), asc(trustedContacts.id));
  res.json({ contacts: rows.map(view) });
}

export async function getContactHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, false);
  if (!ctx) return;
  const id = parseId(req);
  const row = id ? await findOwned(ctx, id) : undefined;
  if (!row) return void notFound(res);
  res.json({ contact: view(row) });
}

export async function createContactHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, true);
  if (!ctx) return;
  const parsed = parseBody(contactCreateSchema, req.body);
  if (!parsed.ok) return badRequest(res, parsed.errors);
  const { isPrimary, ...rest } = parsed.data;
  try {
    const outcome = await ctx.db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: trustedContacts.id })
        .from(trustedContacts)
        .where(eq(trustedContacts.userId, ctx.userId));
      if (existing.length >= MAX_CONTACTS) return 'limit' as const;
      const planLimits = await getPlanLimits(tx as unknown as Db, ctx.userId);
      if (existing.length >= planLimits.maxContacts) return 'plan_limit' as const;
      // The first contact is always primary; later ones only when asked, demoting the old primary.
      const makePrimary = existing.length === 0 || isPrimary === true;
      if (makePrimary && existing.length > 0) {
        await tx
          .update(trustedContacts)
          .set({ isPrimary: false })
          .where(and(eq(trustedContacts.userId, ctx.userId), eq(trustedContacts.isPrimary, true)));
      }
      const [row] = await tx
        .insert(trustedContacts)
        .values({ ...rest, email: rest.email ?? null, userId: ctx.userId, isPrimary: makePrimary })
        .returning();
      return row!;
    });
    if (outcome === 'plan_limit') return void res.status(409).json({ error: 'plan_limit_reached' });
    if (outcome === 'limit') return void res.status(409).json({ error: 'contact_limit_reached' });
    await writeAuditLog(ctx.userId, 'contact.create', 'trusted_contact', outcome.id, { result: 'success' }, ctx.db);
    res.status(201).json({ contact: view(outcome) });
  } catch (err) {
    if (isUniqueViolation(err)) return void res.status(409).json({ error: 'conflict' });
    throw err;
  }
}

/** Makes `id` the user's only primary contact inside one transaction. */
async function setPrimary(ctx: Ctx, id: string): Promise<ContactRow | undefined> {
  return ctx.db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(trustedContacts)
      .where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, ctx.userId)));
    if (!target) return undefined;
    if (target.isPrimary) return target;
    await tx
      .update(trustedContacts)
      .set({ isPrimary: false })
      .where(and(eq(trustedContacts.userId, ctx.userId), eq(trustedContacts.isPrimary, true)));
    const [row] = await tx
      .update(trustedContacts)
      .set({ isPrimary: true })
      .where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, ctx.userId)))
      .returning();
    return row;
  });
}

export async function updateContactHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, true);
  if (!ctx) return;
  const id = parseId(req);
  const current = id ? await findOwned(ctx, id) : undefined;
  if (!id || !current) return void notFound(res);
  const parsed = parseBody(contactUpdateSchema, req.body);
  if (!parsed.ok) return badRequest(res, parsed.errors);
  const { isPrimary, ...fields } = parsed.data;
  if (isPrimary === false && current.isPrimary) {
    // Exactly one primary must exist: the caller has to promote another contact instead.
    return void res.status(409).json({ error: 'primary_required' });
  }
  const set: Partial<typeof trustedContacts.$inferInsert> = { ...fields };
  if (fields.email === undefined) delete set.email;
  const phoneChanged = fields.phone !== undefined && fields.phone !== current.phone;
  const emailChanged = fields.email !== undefined && fields.email !== current.email;
  // A changed number or address was never confirmed, so previous verification no longer applies.
  const reset = (phoneChanged || emailChanged) && current.verificationState === 'verified';
  if (reset) set.verificationState = 'unverified';
  try {
    if (Object.keys(set).length > 0) {
      await ctx.db
        .update(trustedContacts)
        .set(set)
        .where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, ctx.userId)));
    }
    if (phoneChanged || emailChanged) {
      await ctx.db
        .delete(contactVerificationCodes)
        .where(and(eq(contactVerificationCodes.contactId, id), eq(contactVerificationCodes.userId, ctx.userId)));
    }
    if (isPrimary === true) await setPrimary(ctx, id);
  } catch (err) {
    if (isUniqueViolation(err)) return void res.status(409).json({ error: 'conflict' });
    throw err;
  }
  const updated = (await findOwned(ctx, id))!;
  await writeAuditLog(ctx.userId, 'contact.update', 'trusted_contact', id, { result: 'success', field_count: Object.keys(parsed.data).length }, ctx.db);
  res.json({ contact: view(updated) });
}

export async function setPrimaryHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, true);
  if (!ctx) return;
  const id = parseId(req);
  if (!id) return void notFound(res);
  try {
    const row = await setPrimary(ctx, id);
    if (!row) return void notFound(res);
    await writeAuditLog(ctx.userId, 'contact.set_primary', 'trusted_contact', id, { result: 'success' }, ctx.db);
    res.json({ contact: view(row) });
  } catch (err) {
    if (isUniqueViolation(err)) return void res.status(409).json({ error: 'conflict' });
    throw err;
  }
}

export async function deleteContactHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, true);
  if (!ctx) return;
  const id = parseId(req);
  if (!id) return void notFound(res);
  const found = await ctx.db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(trustedContacts)
      .where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, ctx.userId)));
    if (!target) return false;
    await tx.delete(trustedContacts).where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, ctx.userId)));
    if (target.isPrimary) {
      // Keep the invariant: promote the oldest remaining contact.
      const [next] = await tx
        .select({ id: trustedContacts.id })
        .from(trustedContacts)
        .where(eq(trustedContacts.userId, ctx.userId))
        .orderBy(asc(trustedContacts.createdAt), asc(trustedContacts.id))
        .limit(1);
      if (next) await tx.update(trustedContacts).set({ isPrimary: true }).where(eq(trustedContacts.id, next.id));
    }
    return true;
  });
  if (!found) return void notFound(res);
  await writeAuditLog(ctx.userId, 'contact.delete', 'trusted_contact', id, { result: 'success' }, ctx.db);
  res.json({ ok: true });
}

/** Salted per contact so equal codes for different contacts never share a hash. */
export function hashVerificationCode(contactId: string, code: string): string {
  return sha256Hex(`contact-verify:v1:${contactId}:${code}`);
}

function hashesEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function verifyRequestHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, true);
  if (!ctx) return;
  const id = parseId(req);
  const contact = id ? await findOwned(ctx, id) : undefined;
  if (!id || !contact) return void notFound(res);
  const parsed = parseBody(contactVerifyRequestSchema, req.body ?? {});
  if (!parsed.ok) return badRequest(res, parsed.errors);
  const channel = parsed.data.channel ?? 'sms';
  if (channel === 'email' && !contact.email) return badRequest(res, { email: 'required' });
  if (contact.verificationState === 'verified') return void res.json({ ok: true, alreadyVerified: true });
  if (contact.disabled) return void res.status(409).json({ error: 'contact_disabled' });

  const sender = getVerificationSender(channel);
  if (!sender) return void res.status(503).json({ error: 'verification_not_configured' });

  const [previous] = await ctx.db
    .select()
    .from(contactVerificationCodes)
    .where(eq(contactVerificationCodes.contactId, id));
  if (previous && Date.now() - previous.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    res.setHeader('Retry-After', String(Math.ceil(RESEND_COOLDOWN_MS / 1000)));
    return void res.status(429).json({ error: 'too_soon' });
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  const values = { contactId: id, userId: ctx.userId, channel, codeHash: hashVerificationCode(id, code), expiresAt };
  await ctx.db
    .insert(contactVerificationCodes)
    .values(values)
    .onConflictDoUpdate({
      target: contactVerificationCodes.contactId,
      set: { channel, codeHash: values.codeHash, expiresAt, attempts: 0, createdAt: sql`now()` },
    });
  const sent = await sender.send(channel === 'email' ? contact.email! : contact.phone, code);
  if (!sent) {
    await ctx.db.delete(contactVerificationCodes).where(eq(contactVerificationCodes.contactId, id));
    await writeAuditLog(ctx.userId, 'contact.verify_request', 'trusted_contact', id, { result: 'failure', reason: 'send_failed' }, ctx.db);
    return void res.status(502).json({ error: 'verification_send_failed' });
  }
  await writeAuditLog(ctx.userId, 'contact.verify_request', 'trusted_contact', id, { result: 'success', feature: channel }, ctx.db);
  res.json({ ok: true, channel, expiresAt: expiresAt.toISOString() });
}

export async function verifyConfirmHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, true);
  if (!ctx) return;
  const id = parseId(req);
  const contact = id ? await findOwned(ctx, id) : undefined;
  if (!id || !contact) return void notFound(res);
  const parsed = parseBody(contactVerifyConfirmSchema, req.body);
  if (!parsed.ok) return badRequest(res, parsed.errors);

  const [record] = await ctx.db
    .select()
    .from(contactVerificationCodes)
    .where(and(eq(contactVerificationCodes.contactId, id), eq(contactVerificationCodes.userId, ctx.userId)));
  if (!record) return void res.status(400).json({ error: 'invalid_code' });
  if (record.expiresAt.getTime() <= Date.now()) {
    await ctx.db.delete(contactVerificationCodes).where(eq(contactVerificationCodes.id, record.id));
    return void res.status(400).json({ error: 'code_expired' });
  }
  // Count the attempt first (atomic, bounded) so concurrent guesses cannot exceed the limit.
  const [counted] = await ctx.db
    .update(contactVerificationCodes)
    .set({ attempts: sql`${contactVerificationCodes.attempts} + 1` })
    .where(and(eq(contactVerificationCodes.id, record.id), sql`${contactVerificationCodes.attempts} < ${MAX_CODE_ATTEMPTS}`))
    .returning({ attempts: contactVerificationCodes.attempts });
  if (!counted) {
    return void res.status(429).json({ error: 'too_many_attempts' });
  }
  if (!hashesEqual(record.codeHash, hashVerificationCode(id, parsed.data.code))) {
    await writeAuditLog(ctx.userId, 'contact.verify_confirm', 'trusted_contact', id, { result: 'failure', reason: 'invalid_code' }, ctx.db);
    return void res.status(400).json({ error: 'invalid_code', attemptsRemaining: MAX_CODE_ATTEMPTS - counted.attempts });
  }
  await ctx.db.transaction(async (tx) => {
    await tx
      .update(trustedContacts)
      .set({ verificationState: 'verified' })
      .where(and(eq(trustedContacts.id, id), eq(trustedContacts.userId, ctx.userId)));
    await tx.delete(contactVerificationCodes).where(eq(contactVerificationCodes.id, record.id));
  });
  await writeAuditLog(ctx.userId, 'contact.verify_confirm', 'trusted_contact', id, { result: 'success' }, ctx.db);
  res.json({ contact: view((await findOwned(ctx, id))!) });
}
