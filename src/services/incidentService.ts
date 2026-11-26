import { getDb, getRecord, deleteRecord } from '../store/db';
import type { IncidentReport } from '../types';
import { enqueue } from './syncService';
import { isNonEmpty, limitText } from '../utils/validation';

export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_LOCATION_LENGTH = 300;
export const MAX_NOTES_LENGTH = 2000;

export type IncidentSaveMode = 'draft' | 'final';

export interface IncidentInput {
  title: string;
  description: string;
  /** ISO date/time or datetime-local string */
  occurredAt: string;
  location: string;
  notes: string;
}

export type IncidentField = 'title' | 'description';
export type IncidentFieldErrors = Partial<Record<IncidentField, 'title_required' | 'description_required'>>;

export type IncidentResult =
  | { ok: true; report: IncidentReport }
  | { ok: false; errors: IncidentFieldErrors };

/**
 * Final save needs a non-empty title and description; draft save needs only a
 * non-empty title (Req 20.2).
 */
export function validateIncident(
  input: Pick<IncidentInput, 'title' | 'description'>,
  mode: IncidentSaveMode,
): IncidentFieldErrors {
  const errors: IncidentFieldErrors = {};
  if (!isNonEmpty(input.title)) errors.title = 'title_required';
  if (mode === 'final' && !isNonEmpty(input.description)) errors.description = 'description_required';
  return errors;
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `i_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function clean(input: IncidentInput) {
  return {
    title: limitText(input.title.trim(), MAX_TITLE_LENGTH),
    description: limitText(input.description.trim(), MAX_DESCRIPTION_LENGTH),
    occurredAt: input.occurredAt ?? '',
    location: limitText((input.location ?? '').trim(), MAX_LOCATION_LENGTH),
    notes: limitText((input.notes ?? '').trim(), MAX_NOTES_LENGTH),
  };
}

/** Validate and store a new report as draft or final (Req 20.1, 20.2). */
export async function createIncident(input: IncidentInput, mode: IncidentSaveMode): Promise<IncidentResult> {
  const errors = validateIncident(input, mode);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const now = new Date().toISOString();
  const report: IncidentReport = { id: newId(), ...clean(input), state: mode, createdAt: now, updatedAt: now };
  const db = await getDb();
  await db.put('incidentReports', report);
  await enqueue('incident', report.id, 'create');
  return { ok: true, report };
}

/** Update an existing report, optionally changing its draft/final state (Req 20.3). */
export async function updateIncident(
  id: string,
  input: IncidentInput,
  mode: IncidentSaveMode,
): Promise<IncidentResult> {
  const errors = validateIncident(input, mode);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const existing = await getRecord('incidentReports', id);
  if (!existing) throw new Error('Incident report not found');
  const report: IncidentReport = {
    ...existing,
    ...clean(input),
    state: mode,
    updatedAt: new Date().toISOString(),
  };
  const db = await getDb();
  await db.put('incidentReports', report);
  await enqueue('incident', id, 'update');
  return { ok: true, report };
}

/** Remove a report. Callers must obtain deletion confirmation first (Req 20.3). */
export async function deleteIncident(id: string): Promise<void> {
  await deleteRecord('incidentReports', id);
  await enqueue('incident', id, 'delete');
}

export async function getIncident(id: string): Promise<IncidentReport | undefined> {
  return getRecord('incidentReports', id);
}

/** All reports, most recently updated first. */
export async function listIncidents(): Promise<IncidentReport[]> {
  const db = await getDb();
  const all = (await db.getAll('incidentReports')) as IncidentReport[];
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Plain-text view containing every saved field, for Export/Print (Req 20.4). Generated on device. */
export function generateIncidentText(report: IncidentReport): string {
  const or = (v: string) => (v.trim() ? v : '(not provided)');
  return [
    'SHEGUARD Incident Report',
    '========================',
    `Title: ${report.title}`,
    `Status: ${report.state}`,
    `Date/time of incident: ${or(report.occurredAt)}`,
    `Location: ${or(report.location)}`,
    '',
    'Description:',
    or(report.description),
    '',
    'Notes:',
    or(report.notes),
    '',
    `Created: ${report.createdAt}`,
    `Last updated: ${report.updatedAt}`,
  ].join('\n');
}

export type AiStructureResult =
  | { ok: true; structured: string }
  | { ok: false; reason: 'consent_required' | 'unavailable' };

/**
 * Optional AI structuring via the Backend_Proxy (Req 20.5). Nothing is sent
 * unless `consent` is explicitly true for this call (Req 20.6). The prompt
 * forbids adding facts; the result is returned as a suggestion and is never
 * saved automatically. Never throws.
 */
export async function structureIncidentWithAi(
  report: Pick<IncidentReport, 'title' | 'description' | 'occurredAt' | 'location' | 'notes'>,
  consent: boolean,
): Promise<AiStructureResult> {
  if (consent !== true) return { ok: false, reason: 'consent_required' };
  try {
    const health = await fetch('/api/health');
    if (!health.ok) return { ok: false, reason: 'unavailable' };
    const h = (await health.json()) as { configured?: boolean };
    if (h.configured !== true) return { ok: false, reason: 'unavailable' };
    const content =
      'Rewrite the following incident report as a clearly organised summary with headings. ' +
      'Use only the facts provided. Do not add, infer or guess any detail, name, time or place. ' +
      'If a field is empty, write "not provided".\n\n' +
      `Title: ${report.title}\nDate/time: ${report.occurredAt}\nLocation: ${report.location}\n` +
      `Description: ${report.description}\nNotes: ${report.notes}`;
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content }] }),
    });
    if (!res.ok) return { ok: false, reason: 'unavailable' };
    const body = (await res.json()) as { reply?: string };
    if (typeof body.reply !== 'string' || body.reply.length === 0) return { ok: false, reason: 'unavailable' };
    return { ok: true, structured: body.reply };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
