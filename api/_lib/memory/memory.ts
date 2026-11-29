import type { Request, Response } from 'express';
import { and, count, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { aiMemory, consentRecords } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { EncryptionNotConfiguredError, decryptField, encryptField } from '../crypto.js';
import type { Db } from '../db.js';
import { authorize, idParam, invalid, notFound, type AuthedContext } from '../ownedRoute.js';
import { fieldAad } from '../users/fieldAad.js';
import { parseBody } from '../validation/index.js';

export const MEMORY_CATEGORIES = ['preference', 'routine', 'people', 'interest', 'health', 'cycle', 'other'] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];
/** Categories that hold sensitive personal data. They need an explicit confirmation to approve and are never auto-approved. */
export const SENSITIVE_CATEGORIES: readonly MemoryCategory[] = ['health', 'cycle'];
export const isSensitiveCategory = (c: string): boolean => (SENSITIVE_CATEGORIES as readonly string[]).includes(c);

export const MEMORY_TEXT_MAX = 300;
export const MAX_MEMORY_ITEMS = 200;
export const PROMPT_MAX_ITEMS = 20;
export const PROMPT_MAX_CHARS = 2000;

const text = z.string('invalid_type').trim().min(1, 'required').max(MEMORY_TEXT_MAX, 'too_long');
const proposalSchema = z
  .object({ category: z.enum(MEMORY_CATEGORIES, 'invalid_value'), text })
  .strict();
const editSchema = z.object({ text }).strict();
const approveSchema = z.object({ confirmSensitive: z.boolean('invalid_type').optional() }).strict();

interface Payload {
  category: MemoryCategory;
  text: string;
}
type Row = typeof aiMemory.$inferSelect;

function seal(userId: string, payload: Payload): Buffer {
  return encryptField(JSON.stringify(payload), fieldAad.memoryContent(userId));
}
function open(userId: string, row: Row): Payload | null {
  try {
    const p = JSON.parse(decryptField(row.contentEnc, fieldAad.memoryContent(userId))) as Payload;
    return typeof p.text === 'string' && typeof p.category === 'string' ? p : null;
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) throw e;
    return null;
  }
}
function view(userId: string, row: Row) {
  const p = open(userId, row);
  return {
    id: row.id,
    category: p?.category ?? 'other',
    text: p?.text ?? '',
    sensitive: p ? isSensitiveCategory(p.category) : false,
    status: row.approvedAt ? 'approved' : 'proposed',
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** True when the newest ai_memory consent record of the user is "granted". */
export async function hasMemoryConsent(userId: string, db: Db): Promise<boolean> {
  const [latest] = await db
    .select({ state: consentRecords.state })
    .from(consentRecords)
    .where(and(eq(consentRecords.userId, userId), eq(consentRecords.purpose, 'ai_memory')))
    .orderBy(desc(consentRecords.createdAt), desc(consentRecords.id))
    .limit(1);
  return latest?.state === 'granted';
}

/**
 * Approved memory texts for the owning user, for the LLM prompt. Returns [] unless consent is currently granted.
 * Proposed (unapproved) items are never returned. Capped by item count and total characters, newest first.
 */
export async function getApprovedMemoryForPrompt(
  userId: string,
  db: Db,
  limits: { maxItems?: number; maxChars?: number } = {},
): Promise<string[]> {
  const maxItems = limits.maxItems ?? PROMPT_MAX_ITEMS;
  const maxChars = limits.maxChars ?? PROMPT_MAX_CHARS;
  if (maxItems <= 0 || maxChars <= 0) return [];
  if (!(await hasMemoryConsent(userId, db))) return [];
  const rows = await db
    .select()
    .from(aiMemory)
    .where(and(eq(aiMemory.userId, userId), isNotNull(aiMemory.approvedAt)))
    .orderBy(desc(aiMemory.approvedAt), desc(aiMemory.id))
    .limit(maxItems);
  const out: string[] = [];
  let used = 0;
  for (const row of rows) {
    const p = open(userId, row);
    if (!p || !p.text) continue;
    if (used + p.text.length > maxChars) break;
    used += p.text.length;
    out.push(p.text);
  }
  return out;
}

/**
 * Call after a user revokes ai_memory consent. Memory use stops at once because every read checks the latest
 * consent record. This also discards pending proposals (never approved) and reports how many approved items
 * remain so the client can offer deletion (DELETE /api/memory works without consent).
 */
export async function onConsentRevoked(userId: string, db: Db): Promise<{ approvedRemaining: number; offerDelete: boolean }> {
  await db.delete(aiMemory).where(and(eq(aiMemory.userId, userId), isNull(aiMemory.approvedAt)));
  const [c] = await db.select({ n: count() }).from(aiMemory).where(eq(aiMemory.userId, userId));
  const approvedRemaining = c?.n ?? 0;
  await writeAuditLog(userId, 'memory.consent_revoked', 'ai_memory', null, { result: 'success', count: approvedRemaining }, db);
  return { approvedRemaining, offerDelete: approvedRemaining > 0 };
}

async function gated(req: Request, res: Response, write: boolean): Promise<AuthedContext | null> {
  const ctx = await authorize(req, res, { write });
  if (!ctx) return null;
  if (!(await hasMemoryConsent(ctx.user.id, ctx.db))) {
    res.status(403).json({ error: 'consent_required' });
    return null;
  }
  return ctx;
}

/** Wraps a handler so a missing encryption key answers 503 instead of 500. */
function guarded(fn: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      await fn(req, res);
    } catch (e) {
      if (e instanceof EncryptionNotConfiguredError) {
        res.status(503).json({ error: 'encryption_not_configured' });
        return;
      }
      throw e;
    }
  };
}

async function findOwned(ctx: AuthedContext, id: string): Promise<Row | undefined> {
  const [row] = await ctx.db
    .select()
    .from(aiMemory)
    .where(and(eq(aiMemory.id, id), eq(aiMemory.userId, ctx.user.id)));
  return row;
}

export const listMemoryHandler = guarded(async (req, res) => {
  const ctx = await gated(req, res, false);
  if (!ctx) return;
  const rows = await ctx.db
    .select()
    .from(aiMemory)
    .where(eq(aiMemory.userId, ctx.user.id))
    .orderBy(desc(aiMemory.createdAt), desc(aiMemory.id));
  const items = rows.map((r) => view(ctx.user.id, r));
  res.json({
    items: items.filter((i) => i.status === 'approved'),
    proposals: items.filter((i) => i.status === 'proposed'),
  });
});

export const proposeMemoryHandler = guarded(async (req, res) => {
  const ctx = await gated(req, res, true);
  if (!ctx) return;
  const parsed = parseBody(proposalSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const [c] = await ctx.db.select({ n: count() }).from(aiMemory).where(eq(aiMemory.userId, ctx.user.id));
  if ((c?.n ?? 0) >= MAX_MEMORY_ITEMS) {
    res.status(409).json({ error: 'memory_full' });
    return;
  }
  // Stored unapproved (approvedAt null): never used by the AI until the user approves it.
  const [row] = await ctx.db
    .insert(aiMemory)
    .values({ userId: ctx.user.id, contentEnc: seal(ctx.user.id, parsed.data) })
    .returning();
  await writeAuditLog(ctx.user.id, 'memory.propose', 'ai_memory', row!.id, { result: 'success' }, ctx.db);
  res.status(201).json({ item: view(ctx.user.id, row!) });
});

export const approveMemoryHandler = guarded(async (req, res) => {
  const ctx = await gated(req, res, true);
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const parsed = parseBody(approveSchema, req.body ?? {});
  if (!parsed.ok) return invalid(res, parsed.errors);
  const row = await findOwned(ctx, id);
  if (!row) return notFound(res);
  if (row.approvedAt) {
    res.json({ item: view(ctx.user.id, row) });
    return;
  }
  const p = open(ctx.user.id, row);
  if (p && isSensitiveCategory(p.category) && parsed.data.confirmSensitive !== true) {
    res.status(400).json({ error: 'sensitive_confirmation_required' });
    return;
  }
  const [updated] = await ctx.db
    .update(aiMemory)
    .set({ approvedAt: new Date() })
    .where(and(eq(aiMemory.id, id), eq(aiMemory.userId, ctx.user.id)))
    .returning();
  await writeAuditLog(ctx.user.id, 'memory.approve', 'ai_memory', id, { result: 'success' }, ctx.db);
  res.json({ item: view(ctx.user.id, updated!) });
});

export const rejectMemoryHandler = guarded(async (req, res) => {
  const ctx = await gated(req, res, true);
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const row = await findOwned(ctx, id);
  if (!row) return notFound(res);
  if (row.approvedAt) {
    res.status(409).json({ error: 'not_a_proposal' });
    return;
  }
  await ctx.db.delete(aiMemory).where(and(eq(aiMemory.id, id), eq(aiMemory.userId, ctx.user.id)));
  await writeAuditLog(ctx.user.id, 'memory.reject', 'ai_memory', id, { result: 'success' }, ctx.db);
  res.json({ ok: true });
});

export const editMemoryHandler = guarded(async (req, res) => {
  const ctx = await gated(req, res, true);
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const parsed = parseBody(editSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const row = await findOwned(ctx, id);
  if (!row) return notFound(res);
  const p = open(ctx.user.id, row);
  const category = p?.category ?? 'other';
  const [updated] = await ctx.db
    .update(aiMemory)
    .set({ contentEnc: seal(ctx.user.id, { category, text: parsed.data.text }) })
    .where(and(eq(aiMemory.id, id), eq(aiMemory.userId, ctx.user.id)))
    .returning();
  await writeAuditLog(ctx.user.id, 'memory.edit', 'ai_memory', id, { result: 'success' }, ctx.db);
  res.json({ item: view(ctx.user.id, updated!) });
});

/** Deleting is allowed without consent so a user who withdrew consent can still erase their memory. */
export const deleteMemoryHandler = guarded(async (req, res) => {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const deleted = await ctx.db
    .delete(aiMemory)
    .where(and(eq(aiMemory.id, id), eq(aiMemory.userId, ctx.user.id)))
    .returning({ id: aiMemory.id });
  if (deleted.length === 0) return notFound(res);
  await writeAuditLog(ctx.user.id, 'memory.delete', 'ai_memory', id, { result: 'success' }, ctx.db);
  res.json({ ok: true });
});

export const deleteAllMemoryHandler = guarded(async (req, res) => {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const deleted = await ctx.db.delete(aiMemory).where(eq(aiMemory.userId, ctx.user.id)).returning({ id: aiMemory.id });
  await writeAuditLog(ctx.user.id, 'memory.delete_all', 'ai_memory', null, { result: 'success', count: deleted.length }, ctx.db);
  res.json({ ok: true, deleted: deleted.length });
});
