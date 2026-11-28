import type { Request, Response } from 'express';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { conversations, messages } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { decryptField } from '../crypto.ts';
import { authorize, idParam, invalid, notFound } from '../ownedRoute.ts';
import { fieldAad } from '../users/fieldAad.ts';
import { parseBody } from '../validation/index.ts';

export const TITLE_MAX = 120;
export const DEFAULT_TITLE = 'New conversation';
export const MESSAGES_DEFAULT_LIMIT = 50;
export const MESSAGES_MAX_LIMIT = 100;

const titleField = z.string('invalid_type').trim().min(1, 'required').max(TITLE_MAX, 'too_long');
const createSchema = z.object({ title: titleField.optional() }).strict();
const renameSchema = z.object({ title: titleField }).strict();

type ConversationRow = typeof conversations.$inferSelect;

function view(r: ConversationRow) {
  return { id: r.id, title: r.title || DEFAULT_TITLE, createdAt: r.createdAt.toISOString() };
}

/** GET /api/conversations */
export async function listConversationsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const rows = await ctx.db
    .select()
    .from(conversations)
    .where(eq(conversations.userId, ctx.user.id))
    .orderBy(desc(conversations.createdAt))
    .limit(200);
  res.json({ conversations: rows.map(view) });
}

/** POST /api/conversations: creates an empty conversation. */
export async function createConversationHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const parsed = parseBody(createSchema, req.body ?? {});
  if (!parsed.ok) return invalid(res, parsed.errors);
  const [row] = await ctx.db
    .insert(conversations)
    .values({ userId: ctx.user.id, title: parsed.data.title ?? DEFAULT_TITLE })
    .returning();
  await writeAuditLog(ctx.user.id, 'conversation.create', 'conversation', row!.id, {}, ctx.db);
  res.status(201).json({ conversation: view(row!) });
}

async function findOwned(req: Request, res: Response, write: boolean) {
  const ctx = await authorize(req, res, { write });
  if (!ctx) return null;
  const id = idParam(req, res);
  if (!id) return null;
  const [row] = await ctx.db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, ctx.user.id)));
  if (!row) {
    notFound(res);
    return null;
  }
  return { ctx, row };
}

/** GET /api/conversations/:id */
export async function getConversationHandler(req: Request, res: Response): Promise<void> {
  const found = await findOwned(req, res, false);
  if (found) res.json({ conversation: view(found.row) });
}

/** PATCH /api/conversations/:id: rename. */
export async function renameConversationHandler(req: Request, res: Response): Promise<void> {
  const found = await findOwned(req, res, true);
  if (!found) return;
  const parsed = parseBody(renameSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const { ctx, row } = found;
  const [updated] = await ctx.db
    .update(conversations)
    .set({ title: parsed.data.title })
    .where(and(eq(conversations.id, row.id), eq(conversations.userId, ctx.user.id)))
    .returning();
  await writeAuditLog(ctx.user.id, 'conversation.rename', 'conversation', row.id, {}, ctx.db);
  res.json({ conversation: view(updated!) });
}

/** DELETE /api/conversations/:id: messages go with it (ON DELETE CASCADE). */
export async function deleteConversationHandler(req: Request, res: Response): Promise<void> {
  const found = await findOwned(req, res, true);
  if (!found) return;
  await found.ctx.db
    .delete(conversations)
    .where(and(eq(conversations.id, found.row.id), eq(conversations.userId, found.ctx.user.id)));
  await writeAuditLog(found.ctx.user.id, 'conversation.delete', 'conversation', found.row.id, {}, found.ctx.db);
  res.status(204).end();
}

/** DELETE /api/conversations: deletes every conversation (and message) the user owns. */
export async function deleteAllConversationsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const removed = await ctx.db
    .delete(conversations)
    .where(eq(conversations.userId, ctx.user.id))
    .returning({ id: conversations.id });
  await writeAuditLog(ctx.user.id, 'conversation.delete_all', 'conversation', null, { field_count: removed.length }, ctx.db);
  res.json({ deleted: removed.length });
}

function intParam(v: unknown, fallback: number, min: number, max: number): number | null {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !/^\d{1,9}$/.test(v)) return null;
  const n = Number(v);
  return n < min || n > max ? null : n;
}

/** GET /api/conversations/:id/messages?limit=&offset= (oldest first). */
export async function listMessagesHandler(req: Request, res: Response): Promise<void> {
  const found = await findOwned(req, res, false);
  if (!found) return;
  const limit = intParam(req.query.limit, MESSAGES_DEFAULT_LIMIT, 1, MESSAGES_MAX_LIMIT);
  const offset = intParam(req.query.offset, 0, 0, 1_000_000_000);
  if (limit === null || offset === null) return invalid(res, { query: 'invalid_value' });
  const { ctx, row } = found;
  const rows = await ctx.db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, row.id))
    .orderBy(asc(messages.createdAt), asc(messages.id))
    .limit(limit + 1)
    .offset(offset);
  const page = rows.slice(0, limit);
  const [{ n } = { n: 0 }] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(messages)
    .where(eq(messages.conversationId, row.id));
  res.json({
    messages: page.map((m) => ({
      id: m.id,
      role: m.role,
      content: decryptField(m.contentEnc, fieldAad.messageContent(row.userId)),
      source: m.source,
      createdAt: m.createdAt.toISOString(),
    })),
    total: n,
    nextOffset: rows.length > limit ? offset + limit : null,
  });
}
