import type { Request, Response } from 'express';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { revokeAllUserSessions } from '../session.ts';
import { parseBody, uuid } from '../validation/index.ts';
import { adminRead, adminWrite, invalidRequest } from './gate.ts';
import type { Db } from '../db.ts';

const ROLES = ['admin', 'support', 'user'] as const;

const listQuery = z
  .object({
    q: z.string().trim().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();

const roleBody = z.object({ role: z.enum(ROLES, 'invalid_value') }).strict();

/** Only these fields ever leave the server: no password hashes, tokens or health data. */
function toUserView(r: typeof users.$inferSelect) {
  return {
    id: r.id,
    email: r.email,
    role: r.role,
    status: r.suspendedAt ? ('suspended' as const) : ('active' as const),
    createdAt: r.createdAt.toISOString(),
    emailVerified: r.emailVerifiedAt !== null,
  };
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listUsersHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminRead(req, res);
  if (!ctx) return;
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) return invalidRequest(res);
  const { q, limit, offset } = parsed.data;
  const where = q ? sql`lower(${users.email}::text) like ${escapeLike(q.toLowerCase()) + '%'} escape '\\'` : undefined;
  const rows = await ctx.db.select().from(users).where(where).orderBy(desc(users.createdAt), users.id).limit(limit).offset(offset);
  const [total] = await ctx.db.select({ n: count() }).from(users).where(where);
  res.json({ users: rows.map(toUserView), total: Number(total?.n ?? 0), limit, offset });
}

async function activeAdminCount(db: Db): Promise<number> {
  const [r] = await db.select({ n: count() }).from(users).where(and(eq(users.role, 'admin'), isNull(users.suspendedAt)));
  return Number(r?.n ?? 0);
}

async function loadTarget(req: Request, res: Response, db: Db) {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return null;
  }
  const [row] = await db.select().from(users).where(eq(users.id, id.data));
  if (!row) {
    res.status(404).json({ error: 'not_found' });
    return null;
  }
  return row;
}

export async function suspendHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res);
  if (!ctx) return;
  const target = await loadTarget(req, res, ctx.db);
  if (!target) return;
  if (target.id === ctx.actorId) {
    res.status(409).json({ error: 'cannot_modify_self' });
    return;
  }
  if (target.role === 'admin' && !target.suspendedAt && (await activeAdminCount(ctx.db)) <= 1) {
    res.status(409).json({ error: 'last_admin' });
    return;
  }
  const [row] = await ctx.db
    .update(users)
    .set({ suspendedAt: target.suspendedAt ?? new Date() })
    .where(eq(users.id, target.id))
    .returning();
  await revokeAllUserSessions(target.id, { db: ctx.db });
  await writeAuditLog(ctx.actorId, 'admin.user.suspend', 'user', target.id, { result: 'success', role: target.role }, ctx.db);
  res.json({ user: toUserView(row!) });
}

export async function reactivateHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res);
  if (!ctx) return;
  const target = await loadTarget(req, res, ctx.db);
  if (!target) return;
  const [row] = await ctx.db.update(users).set({ suspendedAt: null }).where(eq(users.id, target.id)).returning();
  await writeAuditLog(ctx.actorId, 'admin.user.reactivate', 'user', target.id, { result: 'success' }, ctx.db);
  res.json({ user: toUserView(row!) });
}

export async function changeRoleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res);
  if (!ctx) return;
  const parsed = parseBody(roleBody, req.body);
  if (!parsed.ok) return invalidRequest(res, parsed.errors);
  const target = await loadTarget(req, res, ctx.db);
  if (!target) return;
  const newRole = parsed.data.role;
  if (target.id === ctx.actorId && newRole !== 'admin') {
    res.status(409).json({ error: 'cannot_modify_self' });
    return;
  }
  if (target.role === 'admin' && newRole !== 'admin' && !target.suspendedAt && (await activeAdminCount(ctx.db)) <= 1) {
    res.status(409).json({ error: 'last_admin' });
    return;
  }
  const [row] = await ctx.db.update(users).set({ role: newRole }).where(eq(users.id, target.id)).returning();
  // Privilege changed: force re-authentication for the affected user.
  if (target.role !== newRole && target.id !== ctx.actorId) await revokeAllUserSessions(target.id, { db: ctx.db });
  await writeAuditLog(ctx.actorId, 'admin.user.role_change', 'user', target.id, { result: 'success', role: newRole }, ctx.db);
  res.json({ user: toUserView(row!) });
}
