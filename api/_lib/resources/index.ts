import { Router, type NextFunction, type Request, type Response } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { resources } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { getApiDb, isDatabaseConfigured } from '../db.ts';
import { guardStateChanging } from '../auth/guard.ts';
import { requireRole } from '../session.ts';
import {
  parseBody,
  resourceCreateSchema,
  resourceVerifySchema,
  uuid,
} from '../validation/index.ts';
import { z } from 'zod';

type ResourceRow = typeof resources.$inferSelect;

/** Fields an admin may set directly. Verification fields only change through the verify route. */
const createSchema = resourceCreateSchema.omit({ lastVerifiedAt: true, verifiedBy: true });
const updateSchema = z
  .object(createSchema.partial().shape)
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');

const querySchema = z
  .object({
    category: z.string().trim().min(1).max(50).optional(),
    region: z.string().trim().min(1).max(100).optional(),
    country: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

/** An entry is verified only when it has both a source and a last-verified date (Property 17). */
export function toResourceView(r: ResourceRow) {
  const verified = Boolean(r.source && r.lastVerifiedAt);
  return {
    id: r.id,
    category: r.category,
    name: r.name,
    contact: r.contact,
    region: r.region,
    source: r.source,
    lastVerifiedAt: r.lastVerifiedAt ? r.lastVerifiedAt.toISOString() : null,
    verifiedBy: r.verifiedBy,
    verificationStatus: verified ? ('verified' as const) : ('unverified' as const),
  };
}

function firstString(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

async function listHandler(req: Request, res: Response): Promise<void> {
  const q: Record<string, string> = {};
  for (const k of ['category', 'region', 'country']) {
    const v = firstString((req.query as Record<string, unknown>)[k]);
    if (v !== undefined) q[k] = v;
  }
  const extra = Object.keys(req.query).filter((k) => !['category', 'region', 'country'].includes(k));
  const parsed = querySchema.safeParse(q);
  if (!parsed.success || extra.length) {
    res.status(400).json({ error: 'invalid_request' });
    return;
  }
  const db = await getApiDb();
  const conds = [];
  if (parsed.data.category) conds.push(eq(resources.category, parsed.data.category));
  // The table has one location column; "country" filters the same column as "region".
  const place = parsed.data.region ?? parsed.data.country;
  if (place) conds.push(eq(resources.region, place));
  const rows = await db
    .select()
    .from(resources)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(resources.category), asc(resources.name));
  res.json({ resources: rows.map(toResourceView) });
}

async function getHandler(req: Request, res: Response): Promise<void> {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const db = await getApiDb();
  const [row] = await db.select().from(resources).where(eq(resources.id, id.data));
  if (!row) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json({ resource: toResourceView(row) });
}

/** Shared gate for admin writes: CSRF + rate limit, then admin role. Returns the admin id or null (response sent). */
async function adminGate(req: Request, res: Response): Promise<string | null> {
  if (!(await guardStateChanging(req, res, 'default'))) return null;
  const db = await getApiDb();
  const auth = await requireRole(req, 'admin', { db });
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return null;
  }
  return auth.user.id;
}

async function createHandler(req: Request, res: Response): Promise<void> {
  const adminId = await adminGate(req, res);
  if (!adminId) return;
  const parsed = parseBody(createSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const db = await getApiDb();
  const [row] = await db.insert(resources).values(parsed.data).returning();
  await writeAuditLog(adminId, 'resource.create', 'resource', row!.id, { result: 'success' }, db);
  res.status(201).json({ resource: toResourceView(row!) });
}

async function updateHandler(req: Request, res: Response): Promise<void> {
  const adminId = await adminGate(req, res);
  if (!adminId) return;
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const parsed = parseBody(updateSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const db = await getApiDb();
  // Any edit invalidates the previous verification.
  const [row] = await db
    .update(resources)
    .set({ ...parsed.data, lastVerifiedAt: null, verifiedBy: null })
    .where(eq(resources.id, id.data))
    .returning();
  if (!row) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  await writeAuditLog(adminId, 'resource.update', 'resource', row.id, { result: 'success', field_count: Object.keys(parsed.data).length }, db);
  res.json({ resource: toResourceView(row) });
}

async function deleteHandler(req: Request, res: Response): Promise<void> {
  const adminId = await adminGate(req, res);
  if (!adminId) return;
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const db = await getApiDb();
  const rows = await db.delete(resources).where(eq(resources.id, id.data)).returning({ id: resources.id });
  if (!rows.length) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  await writeAuditLog(adminId, 'resource.delete', 'resource', id.data, { result: 'success' }, db);
  res.json({ ok: true });
}

async function verifyHandler(req: Request, res: Response): Promise<void> {
  const adminId = await adminGate(req, res);
  if (!adminId) return;
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const parsed = parseBody(resourceVerifySchema.omit({ verifiedAt: true }), req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_request', fields: parsed.errors });
    return;
  }
  const db = await getApiDb();
  const [row] = await db
    .update(resources)
    .set({ source: parsed.data.source, lastVerifiedAt: new Date(), verifiedBy: adminId })
    .where(eq(resources.id, id.data))
    .returning();
  if (!row) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  await writeAuditLog(adminId, 'resource.verify', 'resource', row.id, { result: 'success', status: 'verified' }, db);
  res.json({ resource: toResourceView(row) });
}

/** Resource directory routes, mounted at /api/resources. Reads are public; writes are admin only. */
export function resourcesRouter(): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: 'database_not_configured' });
      return;
    }
    next();
  });
  router.get('/', listHandler);
  router.post('/', createHandler);
  router.get('/:id', getHandler);
  router.patch('/:id', updateHandler);
  router.delete('/:id', deleteHandler);
  router.post('/:id/verify', verifyHandler);
  return router;
}
