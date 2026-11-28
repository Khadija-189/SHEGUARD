import { Router, type NextFunction, type Request, type Response } from 'express';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { supportTickets } from '../../../db/schema.ts';
import { guardStateChanging } from '../auth/guard.ts';
import { getApiDb, isDatabaseConfigured } from '../db.ts';
import { rateLimit } from '../rateLimit.ts';
import { requireSession } from '../session.ts';
import { emailField, parseBody, uuid } from '../validation/index.ts';

export const SUBJECT_MAX = 150;
export const MESSAGE_MAX = 2000;

const ticketBody = z
  .object({
    subject: z.string('invalid_type').trim().min(1, 'required').max(SUBJECT_MAX, 'too_long'),
    message: z.string('invalid_type').trim().min(1, 'required').max(MESSAGE_MAX, 'too_long'),
  })
  .strict();

/** `website` is a honeypot: real users never see or fill it. */
const contactBody = z
  .object({
    email: emailField,
    message: z.string('invalid_type').trim().min(1, 'required').max(MESSAGE_MAX, 'too_long'),
    website: z.string('invalid_type').max(500, 'too_long').optional(),
  })
  .strict();

type TicketRow = typeof supportTickets.$inferSelect;

/** Own-ticket view. Staff-only fields do not exist on this table; nothing else is returned. */
const view = (t: TicketRow) => ({
  id: t.id,
  reference: reference(t.id),
  subject: t.subject,
  message: t.body,
  status: t.status,
  createdAt: t.createdAt.toISOString(),
});

/** Short, non-secret reference shown to the sender (first 8 hex digits of the ticket id). */
export const reference = (id: string): string => `SG-${id.slice(0, 8).toUpperCase()}`;

function invalid(res: Response, fields?: Record<string, string>): void {
  res.status(400).json({ error: 'invalid_request', ...(fields ? { fields } : {}) });
}

async function ownerSession(req: Request, res: Response, write: boolean) {
  if (write && !(await guardStateChanging(req, res, 'supportTicket'))) return null;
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

async function createTicket(req: Request, res: Response): Promise<void> {
  const ctx = await ownerSession(req, res, true);
  if (!ctx) return;
  const parsed = parseBody(ticketBody, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const [row] = await ctx.db
    .insert(supportTickets)
    .values({ userId: ctx.userId, subject: parsed.data.subject, body: parsed.data.message })
    .returning();
  res.status(201).json({ ticket: view(row!) });
}

async function listTickets(req: Request, res: Response): Promise<void> {
  const ctx = await ownerSession(req, res, false);
  if (!ctx) return;
  const rows = await ctx.db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.userId, ctx.userId))
    .orderBy(desc(supportTickets.createdAt), supportTickets.id)
    .limit(100);
  res.json({ tickets: rows.map(view) });
}

async function getTicket(req: Request, res: Response): Promise<void> {
  const ctx = await ownerSession(req, res, false);
  if (!ctx) return;
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const [row] = await ctx.db
    .select()
    .from(supportTickets)
    .where(and(eq(supportTickets.id, id.data), isNotNull(supportTickets.userId), eq(supportTickets.userId, ctx.userId)));
  if (!row) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json({ ticket: view(row) });
}

/** POST /api/contact: public. CSRF (token from GET /api/auth/csrf) + strict per-IP rate limit; creates an anonymous ticket. */
export async function contactHandler(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isDatabaseConfigured()) {
    res.status(503).json({ error: 'database_not_configured' });
    return;
  }
  if (!(await guardStateChanging(req, res, 'contact'))) return;
  const parsed = parseBody(contactBody, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const { email, message, website } = parsed.data;
  if (website) {
    // Bot: look like success, store nothing.
    res.status(201).json({ ok: true, ticketReference: reference(crypto.randomUUID()) });
    return;
  }
  const db = await getApiDb();
  const [row] = await db
    .insert(supportTickets)
    .values({ userId: null, subject: 'Contact form message', body: `Reply to: ${email}\n\n${message}` })
    .returning();
  res.status(201).json({ ok: true, ticketReference: reference(row!.id) });
}

/** Signed-in ticket routes, mounted at /api/support-tickets. */
export function supportTicketsRouter(): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: 'database_not_configured' });
      return;
    }
    next();
  });
  router.get('/', listTickets);
  router.post('/', createTicket);
  router.get('/:id', getTicket);
  return router;
}
