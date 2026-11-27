import type { Request, Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { incidents } from '../../../db/schema.ts';
import { writeAuditLog } from '../audit.ts';
import { decryptField, encryptField } from '../crypto.ts';
import { authorize, idParam, invalid, notFound } from '../ownedRoute.ts';
import { blobKeysForIncidents, deleteBlobs } from './attachments.ts';
import { incidentCreateSchema, incidentUpdateSchema, parseBody } from '../validation/index.ts';

type IncidentRow = typeof incidents.$inferSelect;

const descAad = (userId: string) => `incidents.description_enc:${userId}`;
const notesAad = (userId: string) => `incidents.notes_enc:${userId}`;

function view(r: IncidentRow) {
  return {
    id: r.id,
    category: r.category,
    occurredAt: r.occurredAt.toISOString(),
    description: decryptField(r.descriptionEnc, descAad(r.userId)),
    notes: r.notesEnc ? decryptField(r.notesEnc, notesAad(r.userId)) : null,
  };
}

/** GET /api/incidents */
export async function listIncidentsHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const rows = await ctx.db
    .select()
    .from(incidents)
    .where(eq(incidents.userId, ctx.user.id))
    .orderBy(desc(incidents.occurredAt))
    .limit(200);
  res.json({ incidents: rows.map(view) });
}

/** POST /api/incidents: description and notes are encrypted at rest. */
export async function createIncidentHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const parsed = parseBody(incidentCreateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const { category, occurredAt, description, notes } = parsed.data;
  const [row] = await ctx.db
    .insert(incidents)
    .values({
      userId: ctx.user.id,
      category,
      occurredAt: new Date(occurredAt),
      descriptionEnc: encryptField(description, descAad(ctx.user.id)),
      notesEnc: notes ? encryptField(notes, notesAad(ctx.user.id)) : null,
    })
    .returning();
  await writeAuditLog(ctx.user.id, 'incident.create', 'incident', row!.id, {}, ctx.db);
  res.status(201).json({ incident: view(row!) });
}

async function findOwned(req: Request, res: Response, write: boolean) {
  const ctx = await authorize(req, res, { write });
  if (!ctx) return null;
  const id = idParam(req, res);
  if (!id) return null;
  const [row] = await ctx.db
    .select()
    .from(incidents)
    .where(and(eq(incidents.id, id), eq(incidents.userId, ctx.user.id)));
  if (!row) {
    notFound(res);
    return null;
  }
  return { ctx, row };
}

/** GET /api/incidents/:id */
export async function getIncidentHandler(req: Request, res: Response): Promise<void> {
  const found = await findOwned(req, res, false);
  if (found) res.json({ incident: view(found.row) });
}

/** PATCH /api/incidents/:id */
export async function updateIncidentHandler(req: Request, res: Response): Promise<void> {
  const found = await findOwned(req, res, true);
  if (!found) return;
  const parsed = parseBody(incidentUpdateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const { ctx, row } = found;
  const d = parsed.data;
  const patch: Partial<typeof incidents.$inferInsert> = {};
  if (d.category) patch.category = d.category;
  if (d.occurredAt) patch.occurredAt = new Date(d.occurredAt);
  if (d.description) patch.descriptionEnc = encryptField(d.description, descAad(ctx.user.id));
  if (d.notes !== undefined) patch.notesEnc = d.notes ? encryptField(d.notes, notesAad(ctx.user.id)) : null;
  const [updated] = await ctx.db
    .update(incidents)
    .set(patch)
    .where(and(eq(incidents.id, row.id), eq(incidents.userId, ctx.user.id)))
    .returning();
  await writeAuditLog(ctx.user.id, 'incident.update', 'incident', row.id, { field_count: Object.keys(patch).length }, ctx.db);
  res.json({ incident: view(updated!) });
}

/** DELETE /api/incidents/:id */
export async function deleteIncidentHandler(req: Request, res: Response): Promise<void> {
  const found = await findOwned(req, res, true);
  if (!found) return;
  // Remove stored files first; if that fails keep the records so the delete can be retried.
  const failed = await deleteBlobs(await blobKeysForIncidents(found.ctx.db, [found.row.id]));
  if (failed > 0) {
    res.status(502).json({ error: 'storage_failed' });
    return;
  }
  await found.ctx.db
    .delete(incidents)
    .where(and(eq(incidents.id, found.row.id), eq(incidents.userId, found.ctx.user.id)));
  await writeAuditLog(found.ctx.user.id, 'incident.delete', 'incident', found.row.id, {}, found.ctx.db);
  res.status(204).end();
}
