import type { Request, Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { supportTickets } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { parseBody, uuid } from '../validation/index.js';
import { adminRead, adminWrite, invalidRequest } from './gate.js';

export const TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
const STAFF = ['admin', 'support'];

const listQuery = z
  .object({
    status: z.enum(TICKET_STATUSES).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();
const updateBody = z.object({ status: z.enum(TICKET_STATUSES, 'invalid_value') }).strict();

const view = (t: typeof supportTickets.$inferSelect) => ({
  id: t.id,
  subject: t.subject,
  body: t.body,
  status: t.status,
  createdAt: t.createdAt.toISOString(),
});

export async function listTicketsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminRead(req, res, STAFF);
  if (!ctx) return;
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) return invalidRequest(res);
  const { status, limit, offset } = parsed.data;
  const rows = await ctx.db
    .select()
    .from(supportTickets)
    .where(status ? eq(supportTickets.status, status) : undefined)
    .orderBy(desc(supportTickets.createdAt), supportTickets.id)
    .limit(limit)
    .offset(offset);
  res.json({ tickets: rows.map(view), limit, offset });
}

export async function updateTicketHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res, STAFF);
  if (!ctx) return;
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const parsed = parseBody(updateBody, req.body);
  if (!parsed.ok) return invalidRequest(res, parsed.errors);
  const [row] = await ctx.db.update(supportTickets).set({ status: parsed.data.status }).where(eq(supportTickets.id, id.data)).returning();
  if (!row) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  await writeAuditLog(ctx.actorId, 'admin.ticket.update', 'support_ticket', row.id, { result: 'success', status: parsed.data.status }, ctx.db);
  res.json({ ticket: view(row) });
}
