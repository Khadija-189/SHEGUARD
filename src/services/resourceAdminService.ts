import { PAKISTAN_SERVICES } from '../data/pakistanServices';
import { enqueue } from './syncService';
import { deleteRecord, getAllRecords, getDb, getRecord, putRecord } from '../store/db';
import { getItem, setItem } from '../store/localStorage';
import { limitText } from '../utils/validation';
import type { ServiceCategory, ServiceEntry } from '../types';

export const MAX_NAME_LENGTH = 100;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_REGION_LENGTH = 100;
export const MAX_NUMBER_LENGTH = 30;
const SEEDED_KEY = 'sheguard.servicesSeeded';

/** Display order of the category cards (Req 10.1). */
export const SERVICE_CATEGORIES: ServiceCategory[] = [
  'police',
  'ambulance',
  'fire',
  'rescue',
  'hospital',
  'womenSupport',
];

/**
 * Copy the bundled seed into the Local_Store once. A flag prevents re-seeding
 * after a user deletes entries.
 */
export async function ensureSeeded(): Promise<void> {
  if (getItem<boolean>(SEEDED_KEY, false)) return;
  const db = await getDb();
  const tx = db.transaction('serviceEntries', 'readwrite');
  const existing = new Set((await tx.store.getAllKeys()) as string[]);
  for (const entry of PAKISTAN_SERVICES) {
    if (!existing.has(entry.id)) await tx.store.put({ ...entry });
  }
  await tx.done;
  setItem(SEEDED_KEY, true);
}

/** List entries, optionally filtered to one region (Req 10.6). */
export async function listServiceEntries(region?: string): Promise<ServiceEntry[]> {
  await ensureSeeded();
  const all = await getAllRecords('serviceEntries');
  const filtered = region ? all.filter((e) => e.region === region) : all;
  return filtered.sort((a, b) => a.name.localeCompare(b.name));
}

export type ServiceEntryField = 'name' | 'category';

/** Thrown when an entry lacks a name or valid category (Req 24.4). */
export class ResourceValidationError extends Error {
  readonly errors: Partial<Record<ServiceEntryField, string>>;
  constructor(errors: Partial<Record<ServiceEntryField, string>>) {
    super(Object.values(errors).join(' '));
    this.name = 'ResourceValidationError';
    this.errors = errors;
  }
}

/** Field-specific validation messages for name and category (Req 24.4). */
export function validateServiceEntry(
  input: Partial<Pick<ServiceEntry, 'name' | 'category'>>,
): Partial<Record<ServiceEntryField, string>> {
  const errors: Partial<Record<ServiceEntryField, string>> = {};
  if (typeof input.name !== 'string' || input.name.trim() === '') errors.name = 'Name is required.';
  if (!SERVICE_CATEGORIES.includes(input.category as ServiceCategory)) {
    errors.category = 'Category is required and must be a valid category.';
  }
  return errors;
}

function assertValid(input: Partial<Pick<ServiceEntry, 'name' | 'category'>>): void {
  const errors = validateServiceEntry(input);
  if (Object.keys(errors).length > 0) throw new ResourceValidationError(errors);
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `r_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export type ServiceEntryInput = Omit<ServiceEntry, 'id' | 'verificationStatus' | 'lastVerifiedAt'>;

/** Add an entry; it is always stored "unverified" (Req 24.1, 24.3). */
export async function addServiceEntry(input: ServiceEntryInput): Promise<ServiceEntry> {
  await ensureSeeded();
  assertValid(input);
  const entry: ServiceEntry = {
    ...input,
    name: limitText(input.name.trim(), MAX_NAME_LENGTH),
    description: limitText(input.description ?? '', MAX_DESCRIPTION_LENGTH),
    region: limitText(input.region ?? '', MAX_REGION_LENGTH),
    number: limitText(input.number ?? '', MAX_NUMBER_LENGTH),
    id: newId(),
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  };
  await putRecord('serviceEntries', entry);
  await enqueue('resource', entry.id, 'create');
  return entry;
}

/** Delete an entry (Req 24.1). */
export async function deleteServiceEntry(id: string): Promise<void> {
  await ensureSeeded();
  await deleteRecord('serviceEntries', id);
  await enqueue('resource', id, 'delete');
}

export type ServiceEntryEdit = Partial<
  Omit<ServiceEntry, 'id' | 'verificationStatus' | 'lastVerifiedAt'>
>;

/**
 * Edit a Service_Entry (Req 10.7). Any edit persists the change and resets
 * the entry to "unverified" with no verification date, until it is
 * explicitly re-verified via `verifyServiceEntry`. Callers cannot set the
 * verification fields through an edit.
 */
export async function updateServiceEntry(id: string, changes: ServiceEntryEdit): Promise<ServiceEntry> {
  await ensureSeeded();
  const existing = await getRecord('serviceEntries', id);
  if (!existing) throw new Error(`Service entry not found: ${id}`);
  const updated: ServiceEntry = {
    ...existing,
    ...changes,
    id: existing.id,
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  };
  assertValid(updated);
  await putRecord('serviceEntries', updated);
  await enqueue('resource', id, 'update');
  return updated;
}

/** Explicitly mark an entry verified with a last-verified date (Req 10.7). */
export async function verifyServiceEntry(
  id: string,
  verifiedAt: string = new Date().toISOString(),
): Promise<ServiceEntry> {
  await ensureSeeded();
  const existing = await getRecord('serviceEntries', id);
  if (!existing) throw new Error(`Service entry not found: ${id}`);
  const updated: ServiceEntry = { ...existing, verificationStatus: 'verified', lastVerifiedAt: verifiedAt };
  await putRecord('serviceEntries', updated);
  await enqueue('resource', id, 'update');
  return updated;
}

/** Distinct regions present in the directory, sorted. */
export async function listRegions(): Promise<string[]> {
  await ensureSeeded();
  const all = await getAllRecords('serviceEntries');
  return [...new Set(all.map((e) => e.region))].sort();
}

/** Group entries by category in display order; empty categories are kept. */
export function groupByCategory(
  entries: ServiceEntry[],
): Record<ServiceCategory, ServiceEntry[]> {
  const groups = Object.fromEntries(SERVICE_CATEGORIES.map((c) => [c, [] as ServiceEntry[]])) as Record<
    ServiceCategory,
    ServiceEntry[]
  >;
  for (const e of entries) groups[e.category]?.push(e);
  return groups;
}

// --- JSON export / import (Req 24.6, 24.7, 24.8) ---------------------------

const EXPORT_VERSION = 1;

/** Serialize all entries (sorted by id for a deterministic result) to JSON. */
export async function exportServiceEntries(): Promise<string> {
  await ensureSeeded();
  const all = await getAllRecords('serviceEntries');
  const entries = all.sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({ version: EXPORT_VERSION, entries }, null, 2);
}

const isStr = (v: unknown): v is string => typeof v === 'string';

function parseEntry(raw: unknown, index: number): ServiceEntry {
  const where = `entries[${index}]`;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${where} must be an object.`);
  }
  const r = raw as Record<string, unknown>;
  if (!isStr(r.id) || r.id === '') throw new Error(`${where}.id must be a non-empty string.`);
  if (!isStr(r.name) || r.name.trim() === '') throw new Error(`${where}.name is required.`);
  if (!SERVICE_CATEGORIES.includes(r.category as ServiceCategory)) {
    throw new Error(`${where}.category must be one of: ${SERVICE_CATEGORIES.join(', ')}.`);
  }
  for (const k of ['number', 'description', 'region'] as const) {
    if (!isStr(r[k])) throw new Error(`${where}.${k} must be a string.`);
  }
  if (r.verificationStatus !== 'verified' && r.verificationStatus !== 'unverified') {
    throw new Error(`${where}.verificationStatus must be "verified" or "unverified".`);
  }
  if (r.lastVerifiedAt !== null && !isStr(r.lastVerifiedAt)) {
    throw new Error(`${where}.lastVerifiedAt must be a string or null.`);
  }
  for (const k of ['mapLink', 'website'] as const) {
    if (r[k] !== undefined && !isStr(r[k])) throw new Error(`${where}.${k} must be a string when present.`);
  }
  const entry: ServiceEntry = {
    id: r.id,
    category: r.category as ServiceCategory,
    name: r.name,
    number: r.number as string,
    description: r.description as string,
    region: r.region as string,
    verificationStatus: r.verificationStatus,
    lastVerifiedAt: r.lastVerifiedAt as string | null,
  };
  if (r.mapLink !== undefined) entry.mapLink = r.mapLink as string;
  if (r.website !== undefined) entry.website = r.website as string;
  return entry;
}

/** Parse and validate an export file. Throws a descriptive Error; touches no stored data. */
export function parseServiceEntriesJson(json: string): ServiceEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('Import file is not valid JSON.');
  }
  const list = Array.isArray(data) ? data : (data as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(list)) throw new Error('Import file must contain an "entries" array.');
  const entries = list.map(parseEntry);
  const ids = new Set<string>();
  for (const e of entries) {
    if (ids.has(e.id)) throw new Error(`Duplicate entry id: ${e.id}`);
    ids.add(e.id);
  }
  return entries;
}

/**
 * Replace all stored entries with the imported list in one transaction.
 * An invalid file is rejected before any write, leaving stored data unchanged.
 */
export async function importServiceEntries(json: string): Promise<ServiceEntry[]> {
  const entries = parseServiceEntriesJson(json);
  await ensureSeeded();
  const db = await getDb();
  const tx = db.transaction('serviceEntries', 'readwrite');
  await tx.store.clear();
  for (const e of entries) await tx.store.put(e);
  await tx.done;
  for (const e of entries) await enqueue('resource', e.id, 'update');
  return entries;
}
