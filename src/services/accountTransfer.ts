import { getDb } from '../store/db';
import type { ExportFile, LocalData } from '../shared/exportFormat';
import type { IncidentReport, Journey, SafePlace, SosRecord, TrustedContact } from '../types';
import { enqueue } from './syncService';

/**
 * Device-side data export/import using the shared `sheguard-export` file format
 * (src/shared/exportFormat.ts). Works signed out: nothing here talks to the network.
 *
 * Export covers contacts, SOS records, journeys, safe places and incident reports. It never includes PINs,
 * the sync queue or anything stored for other apps. Import is only into EMPTY device stores, is all-or-nothing
 * (one IndexedDB transaction) and gives every record a new id.
 */

export const LOCAL_SECTIONS = ['contacts', 'sosRecords', 'journeys', 'safePlaces', 'incidentReports'] as const;
type LocalSection = (typeof LOCAL_SECTIONS)[number];

const newId = () => globalThis.crypto?.randomUUID?.() ?? `i_${Date.now()}_${Math.random().toString(36).slice(2)}`;

/** Reads the device stores into an export file object (not yet serialized). */
export async function exportLocalData(): Promise<ExportFile> {
  const { EXPORT_FORMAT, EXPORT_FORMAT_VERSION } = await import('../shared/exportFormat');
  const db = await getDb();
  const local: LocalData = {
    contacts: (await db.getAll('contacts')) as TrustedContact[],
    sosRecords: (await db.getAll('sosRecords')) as SosRecord[],
    journeys: (await db.getAll('journeys')) as Journey[],
    safePlaces: (await db.getAll('safePlaces')) as SafePlace[],
    incidentReports: (await db.getAll('incidentReports')) as IncidentReport[],
  };
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    source: 'local',
    exportedAt: new Date().toISOString(),
    note: 'Data from this device only. PINs and the sync queue are not included. Incident attachments are not supported locally.',
    trustedContacts: [],
    emergencyEvents: [],
    journeys: [],
    journeyContacts: [],
    checkIns: [],
    incidents: [],
    attachments: [],
    cycleRecords: [],
    aiMemory: [],
    conversations: [],
    messages: [],
    consentRecords: [],
    local,
  };
}

/** Triggers a browser download of `data` as pretty-printed JSON. */
export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type ReadFileResult =
  | { ok: true; file: ExportFile; raw: unknown; counts: { section: string; count: number }[] }
  | { ok: false; reason: 'too_large' | 'not_json' | 'not_sheguard_export' | 'unsupported_version' | 'invalid' };

/** Parses and validates export-file text. Foreign or malformed files are rejected whole. */
export async function parseImportText(text: string): Promise<ReadFileResult> {
  const { MAX_IMPORT_BYTES, parseExportFile, countSections } = await import('../shared/exportFormat');
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, reason: 'too_large' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not_json' };
  }
  const parsed = parseExportFile(raw);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  return { ok: true, file: parsed.file, raw, counts: countSections(parsed.file) };
}

/** Reads a user-chosen File (size is checked before reading it into memory). */
export async function readImportFile(file: File): Promise<ReadFileResult> {
  const { MAX_IMPORT_BYTES } = await import('../shared/exportFormat');
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, reason: 'too_large' };
  return parseImportText(await file.text());
}

/** True when none of the device data stores holds a record. */
export async function isLocalDataEmpty(): Promise<boolean> {
  const db = await getDb();
  for (const name of LOCAL_SECTIONS) if ((await db.count(name)) > 0) return false;
  return true;
}

export interface LocalImportReport {
  imported: Partial<Record<LocalSection, number>>;
  /** Sections of the file that cannot be stored on this device (account-only data), with row counts. */
  notSupportedLocally: Record<string, number>;
}

export type LocalImportResult = { ok: true; report: LocalImportReport } | { ok: false; reason: 'local_not_empty' | 'nothing_to_import' | 'failed' };

const TITLE_BY_CATEGORY: Record<string, string> = {
  harassment: 'Harassment',
  stalking: 'Stalking',
  assault: 'Assault',
  online_abuse: 'Online abuse',
  theft: 'Theft',
  other: 'Other incident',
};

/** Account-only sections that a device import skips; counted so the result is honest about it. */
function unsupportedFor(file: ExportFile): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (k: string, n: number) => {
    if (n > 0) out[k] = n;
  };
  add('emergencyEvents', file.emergencyEvents.length);
  add('journeys', file.journeys.length);
  add('checkIns', file.checkIns.length);
  add('cycleRecords', file.cycleRecords.length);
  add('aiMemory', file.aiMemory.length);
  add('conversations', file.conversations.length);
  add('messages', file.messages.length);
  add('consentRecords', file.consentRecords.length);
  return out;
}

/** Converts any valid file into device-store records with new ids. */
function toLocalData(file: ExportFile): { data: LocalData; notSupported: Record<string, number> } {
  if (file.source === 'local' && file.local) return { data: file.local, notSupported: {} };
  const now = new Date().toISOString();
  return {
    data: {
      contacts: file.trustedContacts.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        isPrimary: c.isPrimary,
        shareSelected: false,
        createdAt: now,
        updatedAt: now,
      })),
      sosRecords: [],
      journeys: [],
      safePlaces: [],
      incidentReports: file.incidents
        .filter((i) => i.description)
        .map((i) => ({
          id: i.id,
          title: TITLE_BY_CATEGORY[i.category] ?? 'Incident',
          description: i.description ?? '',
          occurredAt: i.occurredAt,
          location: '',
          notes: i.notes ?? '',
          state: 'final' as const,
          createdAt: now,
          updatedAt: now,
        })),
    },
    notSupported: unsupportedFor(file),
  };
}

/**
 * Writes a validated file into the (empty) device stores in one transaction. Records get new ids and
 * references are re-pointed; each record is queued for sync like any other local write.
 */
export async function importIntoLocal(file: ExportFile): Promise<LocalImportResult> {
  const { data, notSupported } = toLocalData(file);
  const total = LOCAL_SECTIONS.reduce((n, k) => n + data[k].length, 0);
  if (total === 0) return { ok: false, reason: 'nothing_to_import' };
  if (!(await isLocalDataEmpty())) return { ok: false, reason: 'local_not_empty' };

  const contactIds = new Map<string, string>();
  const contacts: TrustedContact[] = data.contacts.map((c) => {
    const id = newId();
    contactIds.set(c.id, id);
    return { ...c, id };
  });
  const sos: SosRecord[] = data.sosRecords.map((r) => ({
    ...r,
    id: newId(),
    recipientContactIds: r.recipientContactIds.map((c) => contactIds.get(c)).filter((c): c is string => !!c),
  }));
  const journeys: Journey[] = data.journeys.map((j) => ({ ...j, id: newId(), emergencyContactId: contactIds.get(j.emergencyContactId) ?? '' }));
  const places: SafePlace[] = data.safePlaces.map((p) => ({ ...p, id: newId() }));
  const reports: IncidentReport[] = data.incidentReports.map((r) => ({ ...r, id: newId() }));

  try {
    const db = await getDb();
    const tx = db.transaction([...LOCAL_SECTIONS], 'readwrite');
    // Re-check emptiness inside the transaction so two tabs cannot both import.
    for (const name of LOCAL_SECTIONS) {
      if ((await tx.objectStore(name).count()) > 0) {
        tx.abort();
        await tx.done.catch(() => undefined);
        return { ok: false, reason: 'local_not_empty' };
      }
    }
    for (const r of contacts) tx.objectStore('contacts').put(r);
    for (const r of sos) tx.objectStore('sosRecords').put(r);
    for (const r of journeys) tx.objectStore('journeys').put(r);
    for (const r of places) tx.objectStore('safePlaces').put(r);
    for (const r of reports) tx.objectStore('incidentReports').put(r);
    await tx.done;
    for (const r of contacts) await enqueue('contact', r.id, 'create');
    for (const r of sos) await enqueue('sos', r.id, 'create');
    for (const r of journeys) await enqueue('journey', r.id, 'create');
    for (const r of places) await enqueue('safePlace', r.id, 'create');
    for (const r of reports) await enqueue('incident', r.id, 'create');
  } catch {
    return { ok: false, reason: 'failed' };
  }
  return {
    ok: true,
    report: {
      imported: {
        contacts: contacts.length,
        sosRecords: sos.length,
        journeys: journeys.length,
        safePlaces: places.length,
        incidentReports: reports.length,
      },
      notSupportedLocally: notSupported,
    },
  };
}
