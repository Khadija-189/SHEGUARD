import type { Request, Response } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { cycleRecords } from '../../../db/schema.js';
import {
  consultationSuggestion,
  estimateNextPeriod,
  validateCycleDates,
  type CycleEntry,
} from '../../../src/shared/cycle.js';
import { writeAuditLog } from '../audit.js';
import { DecryptionError, EncryptionNotConfiguredError, decryptField, encryptField } from '../crypto.js';
import type { Db } from '../db.js';
import { authorize, idParam, invalid, notFound } from '../ownedRoute.js';
import { fieldAad } from '../users/fieldAad.js';
import { cycleCreateSchema, cycleUpdateSchema, parseBody } from '../validation/index.js';

type CycleRow = typeof cycleRecords.$inferSelect;

const MAX_RECORDS_PER_USER = 600;

interface Sensitive {
  symptoms: string[];
  flow: string | null;
}

/**
 * symptoms_enc holds one encrypted JSON document `{"s": [...], "f": "heavy"}` (the schema has no flow
 * column). Rows imported from an export hold plain text instead; it is read as a comma-separated list.
 */
function encodeSensitive(s: Sensitive): string {
  return JSON.stringify({ s: s.symptoms, f: s.flow });
}

function decodeSensitive(text: string | null): Sensitive {
  if (!text) return { symptoms: [], flow: null };
  try {
    const v = JSON.parse(text) as { s?: unknown; f?: unknown };
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return {
        symptoms: Array.isArray(v.s) ? v.s.filter((x): x is string => typeof x === 'string') : [],
        flow: typeof v.f === 'string' ? v.f : null,
      };
    }
  } catch {
    // plain text from an import
  }
  return {
    symptoms: text
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
    flow: null,
  };
}

function readField(data: Uint8Array | null, aad: string): string | null {
  if (!data) return null;
  try {
    return decryptField(data, aad);
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) throw e;
    if (e instanceof DecryptionError) return null;
    throw e;
  }
}

export function decodeRow(r: CycleRow) {
  const sens = decodeSensitive(readField(r.symptomsEnc, fieldAad.cycleSymptoms(r.userId)));
  return {
    id: r.id,
    periodStart: r.startDate,
    periodEnd: r.endDate,
    symptoms: sens.symptoms,
    flow: sens.flow,
    notes: readField(r.notesEnc, fieldAad.cycleNotes(r.userId)),
  };
}
export type CycleView = ReturnType<typeof decodeRow>;

const toEntry = (v: CycleView): CycleEntry => ({
  startDate: v.periodStart,
  endDate: v.periodEnd,
  symptoms: v.symptoms,
  flow: v.flow,
});

/** Today in UTC as YYYY-MM-DD. The one-day tolerance covers every time zone. */
const todayUtc = () => new Date().toISOString().slice(0, 10);

function dateErrors(start: string, end: string | null | undefined): Record<string, string> | null {
  const e = validateCycleDates(start, end, todayUtc());
  const out: Record<string, string> = {};
  if (e.startDate) out.periodStart = e.startDate;
  if (e.endDate) out.periodEnd = e.endDate;
  return Object.keys(out).length ? out : null;
}

async function loadAll(db: Db, userId: string): Promise<CycleView[]> {
  const rows = await db
    .select()
    .from(cycleRecords)
    .where(eq(cycleRecords.userId, userId))
    .orderBy(desc(cycleRecords.startDate))
    .limit(MAX_RECORDS_PER_USER);
  return rows.map(decodeRow);
}

function encryptionUnavailable(res: Response): void {
  res.status(503).json({ error: 'encryption_not_configured' });
}

/** GET /api/cycle */
export async function listCycleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  try {
    const records = await loadAll(ctx.db, ctx.user.id);
    res.json({ records, suggestion: consultationSuggestion(records.map(toEntry)) });
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) return encryptionUnavailable(res);
    throw e;
  }
}

/** GET /api/cycle/estimate */
export async function estimateCycleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  try {
    const records = await loadAll(ctx.db, ctx.user.id);
    const entries = records.map(toEntry);
    res.json({ estimate: estimateNextPeriod(entries), suggestion: consultationSuggestion(entries) });
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) return encryptionUnavailable(res);
    throw e;
  }
}

/** POST /api/cycle */
export async function createCycleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const parsed = parseBody(cycleCreateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const d = parsed.data;
  const bad = dateErrors(d.periodStart, d.periodEnd);
  if (bad) return invalid(res, bad);
  const userId = ctx.user.id;
  const existing = await ctx.db.select({ id: cycleRecords.id }).from(cycleRecords).where(eq(cycleRecords.userId, userId)).limit(MAX_RECORDS_PER_USER);
  if (existing.length >= MAX_RECORDS_PER_USER) {
    res.status(409).json({ error: 'record_limit_reached' });
    return;
  }
  const sens: Sensitive = { symptoms: d.symptoms ?? [], flow: d.flow ?? null };
  const hasSens = sens.symptoms.length > 0 || sens.flow !== null;
  try {
    const [row] = await ctx.db
      .insert(cycleRecords)
      .values({
        userId,
        startDate: d.periodStart,
        endDate: d.periodEnd ?? null,
        symptomsEnc: hasSens ? encryptField(encodeSensitive(sens), fieldAad.cycleSymptoms(userId)) : null,
        notesEnc: d.notes ? encryptField(d.notes, fieldAad.cycleNotes(userId)) : null,
      })
      .returning();
    await writeAuditLog(userId, 'cycle.create', 'cycle_record', row!.id, {}, ctx.db);
    const all = await loadAll(ctx.db, userId);
    res.status(201).json({ record: decodeRow(row!), suggestion: consultationSuggestion(all.map(toEntry)) });
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) return encryptionUnavailable(res);
    throw e;
  }
}

async function findOwned(db: Db, userId: string, id: string): Promise<CycleRow | undefined> {
  const [row] = await db
    .select()
    .from(cycleRecords)
    .where(and(eq(cycleRecords.id, id), eq(cycleRecords.userId, userId)));
  return row;
}

/** GET /api/cycle/:id */
export async function getCycleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: false });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const row = await findOwned(ctx.db, ctx.user.id, id);
  if (!row) return notFound(res);
  try {
    res.json({ record: decodeRow(row) });
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) return encryptionUnavailable(res);
    throw e;
  }
}

/** PATCH /api/cycle/:id: any non-empty subset of the create fields; null clears optional fields. */
export async function updateCycleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const parsed = parseBody(cycleUpdateSchema, req.body);
  if (!parsed.ok) return invalid(res, parsed.errors);
  const row = await findOwned(ctx.db, ctx.user.id, id);
  if (!row) return notFound(res);
  const d = parsed.data;
  const userId = ctx.user.id;
  const start = d.periodStart ?? row.startDate;
  const end = d.periodEnd !== undefined ? d.periodEnd : row.endDate;
  const bad = dateErrors(start, end);
  if (bad) return invalid(res, bad);
  try {
    const patch: Partial<typeof cycleRecords.$inferInsert> = { startDate: start, endDate: end ?? null };
    if (d.symptoms !== undefined || d.flow !== undefined) {
      const current = decodeSensitive(readField(row.symptomsEnc, fieldAad.cycleSymptoms(userId)));
      const next: Sensitive = {
        symptoms: d.symptoms ?? current.symptoms,
        flow: d.flow !== undefined ? d.flow : current.flow,
      };
      patch.symptomsEnc =
        next.symptoms.length || next.flow ? encryptField(encodeSensitive(next), fieldAad.cycleSymptoms(userId)) : null;
    }
    if (d.notes !== undefined) {
      patch.notesEnc = d.notes ? encryptField(d.notes, fieldAad.cycleNotes(userId)) : null;
    }
    const [updated] = await ctx.db
      .update(cycleRecords)
      .set(patch)
      .where(and(eq(cycleRecords.id, id), eq(cycleRecords.userId, userId)))
      .returning();
    await writeAuditLog(userId, 'cycle.update', 'cycle_record', id, { field_count: Object.keys(d).length }, ctx.db);
    const all = await loadAll(ctx.db, userId);
    res.json({ record: decodeRow(updated!), suggestion: consultationSuggestion(all.map(toEntry)) });
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) return encryptionUnavailable(res);
    throw e;
  }
}

/** DELETE /api/cycle/:id */
export async function deleteCycleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const id = idParam(req, res);
  if (!id) return;
  const deleted = await ctx.db
    .delete(cycleRecords)
    .where(and(eq(cycleRecords.id, id), eq(cycleRecords.userId, ctx.user.id)))
    .returning({ id: cycleRecords.id });
  if (deleted.length === 0) return notFound(res);
  await writeAuditLog(ctx.user.id, 'cycle.delete', 'cycle_record', id, {}, ctx.db);
  res.status(204).end();
}

/** DELETE /api/cycle: removes every cycle record of the signed-in user. */
export async function deleteAllCycleHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true });
  if (!ctx) return;
  const deleted = await ctx.db
    .delete(cycleRecords)
    .where(eq(cycleRecords.userId, ctx.user.id))
    .returning({ id: cycleRecords.id });
  await writeAuditLog(ctx.user.id, 'cycle.delete_all', 'cycle_record', null, { count: deleted.length }, ctx.db);
  res.json({ ok: true, deleted: deleted.length });
}

/** Oldest first; used by the prompt summary. */
export async function loadStartDates(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ startDate: cycleRecords.startDate })
    .from(cycleRecords)
    .where(eq(cycleRecords.userId, userId))
    .orderBy(asc(cycleRecords.startDate));
  return rows.map((r) => r.startDate);
}
