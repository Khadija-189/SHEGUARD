import { z } from 'zod';
import { CONSENT_PURPOSES } from './consentPurposes.js';

/**
 * SHEGUARD data export file, format `sheguard-export`, version 1.
 *
 * One schema shared by the server (GET /api/users/export, POST /api/users/import) and the client
 * (src/services/accountTransfer.ts). It is pure zod: no DOM or Node imports.
 *
 * Two kinds of file:
 * - `source: "server"`: account data in the server's data model. Importable into an EMPTY account
 *   (POST /api/users/import) and, partly, into this device's IndexedDB while signed out.
 * - `source: "local"`: this device's IndexedDB data under `local`. Importable only into this device's
 *   (empty) IndexedDB stores.
 *
 * What is never in a file: password hashes, session or reset tokens, PINs, attachment file bytes
 * (attachment metadata is listed for information only), and provider delivery receipts are not imported.
 * Ids inside a file are only labels that tie records of the same file together; importers generate new ids.
 */
export const EXPORT_FORMAT = 'sheguard-export';
export const EXPORT_FORMAT_VERSION = 1;
/** Largest file the importers accept. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const MAX_ROWS = 2000;
const MAX_TEXT = 10_000;

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const ref = z.string().min(1).max(64);
const dateTime = z
  .string()
  .regex(ISO_DATETIME)
  .refine((v) => !Number.isNaN(Date.parse(v)));
const calendarDate = z
  .string()
  .regex(ISO_DATE)
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v);
const text = (max = MAX_TEXT) => z.string().max(max);
const rows = <T extends z.ZodType>(item: T) => z.array(item).max(MAX_ROWS).default([]);

const trustedContact = z.object({
  id: ref,
  name: z.string().trim().min(1).max(100),
  phone: z.string().transform((v) => v.replace(/[\s-]/g, '')).pipe(z.string().regex(/^\+?\d{7,15}$/)),
  email: z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/).nullish(),
  isPrimary: z.boolean().default(false),
  notifySos: z.boolean().default(true),
  notifyJourney: z.boolean().default(true),
  notifyCheckin: z.boolean().default(true),
  disabled: z.boolean().default(false),
});

const emergencyEvent = z.object({
  id: ref,
  mode: z.enum(['real', 'test']),
  locationConsent: z.boolean().default(false),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  /** Decrypted prepared message; null when the exporting server could not decrypt it. */
  message: text(2000).nullish(),
  contactIds: z.array(ref).max(50).default([]),
  status: z.enum(['active', 'cancelled']).default('active'),
  deliveryStatus: z.string().max(40).default('not_attempted'),
  createdAt: dateTime.optional(),
});

const journey = z.object({
  id: ref,
  startText: z.string().trim().min(1).max(200),
  destinationText: z.string().trim().min(1).max(200),
  eta: dateTime,
  status: z.enum(['planned', 'active', 'completed', 'cancelled']),
  shareConsent: z.boolean().default(false),
  checkInIntervalMinutes: z.number().int().min(5).max(240).nullish(),
  missedCheckinDeadline: dateTime.nullish(),
  arrivedAt: dateTime.nullish(),
  createdAt: dateTime.optional(),
});

const journeyContact = z.object({ journeyId: ref, contactId: ref });

const checkIn = z.object({
  id: ref,
  journeyId: ref,
  dueAt: dateTime,
  confirmedAt: dateTime.nullish(),
  status: z.enum(['pending', 'confirmed', 'missed']),
});

export const INCIDENT_CATEGORIES = ['harassment', 'stalking', 'assault', 'online_abuse', 'theft', 'other'] as const;
const incident = z.object({
  id: ref,
  category: z.enum(INCIDENT_CATEGORIES),
  occurredAt: dateTime,
  description: text(2000).nullish(),
  notes: text(2000).nullish(),
});

/** Attachment metadata only; file bytes are never part of an export and are not imported. */
const attachmentInfo = z.object({
  id: ref.optional(),
  incidentId: ref.optional(),
  contentType: z.string().max(100).optional(),
  sizeBytes: z.number().optional(),
});

const cycleRecord = z
  .object({
    id: ref,
    startDate: calendarDate,
    endDate: calendarDate.nullish(),
    symptoms: text(2000).nullish(),
    notes: text(2000).nullish(),
  })
  .refine((c) => !c.endDate || c.endDate >= c.startDate, { message: 'end_before_start', path: ['endDate'] });

const aiMemoryItem = z.object({
  id: ref,
  content: text(2000).nullish(),
  approvedAt: dateTime.nullish(),
  createdAt: dateTime.optional(),
});

const conversation = z.object({ id: ref, title: text(200).default(''), createdAt: dateTime.optional() });

const message = z.object({
  id: ref,
  conversationId: ref,
  role: z.enum(['user', 'assistant']),
  content: text(MAX_TEXT).nullish(),
  source: z.enum(['llm', 'local_demo']),
  createdAt: dateTime.optional(),
});

export { CONSENT_PURPOSES };
const consentRecord = z.object({
  purpose: z.enum(CONSENT_PURPOSES),
  state: z.enum(['granted', 'revoked']),
  policyVersion: z.string().min(1).max(40),
  createdAt: dateTime,
});

// --- device (IndexedDB) data ------------------------------------------------------------------

const localContact = z.object({
  id: ref,
  name: z.string().trim().min(1).max(100),
  phone: z.string().transform((v) => v.replace(/[\s-]/g, '')).pipe(z.string().regex(/^\+?\d{7,15}$/)),
  isPrimary: z.boolean().default(false),
  shareSelected: z.boolean().default(false),
  createdAt: dateTime,
  updatedAt: dateTime,
});

const localSosRecord = z.object({
  id: ref,
  createdAt: dateTime,
  status: z.enum(['prepared', 'test']),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy: z.number().min(0).max(1_000_000),
      mapLink: text(500),
    })
    .nullable(),
  recipientContactIds: z.array(ref).max(50).default([]),
  message: text(2000),
});

const localJourney = z.object({
  id: ref,
  start: text(200),
  destination: text(200),
  date: calendarDate,
  departureTime: z.string().regex(/^\d{2}:\d{2}$/),
  arrivalTime: z.string().regex(/^\d{2}:\d{2}$/),
  emergencyContactId: z.string().max(64),
  notes: text(2000).default(''),
  buddyName: text(100).optional(),
  status: z.enum(['active', 'ended']),
  checkIns: z.array(z.object({ timestamp: dateTime })).max(500).default([]),
});

const localSafePlace = z.object({
  id: ref,
  name: z.string().min(1).max(200),
  address: text(500),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

const localIncident = z.object({
  id: ref,
  title: text(200),
  description: text(5000),
  occurredAt: z.string().max(40),
  location: text(500).default(''),
  notes: text(2000).default(''),
  state: z.enum(['draft', 'final']),
  createdAt: dateTime,
  updatedAt: dateTime,
});

export const localDataSchema = z.object({
  contacts: rows(localContact),
  sosRecords: rows(localSosRecord),
  journeys: rows(localJourney),
  safePlaces: rows(localSafePlace),
  incidentReports: rows(localIncident),
});
export type LocalData = z.infer<typeof localDataSchema>;

function duplicates(items: ReadonlyArray<{ id: string }>): boolean {
  return new Set(items.map((i) => i.id)).size !== items.length;
}

export const exportFileSchema = z
  .object({
    format: z.literal(EXPORT_FORMAT),
    formatVersion: z.literal(EXPORT_FORMAT_VERSION),
    source: z.enum(['server', 'local']),
    exportedAt: dateTime,
    encryptedFields: z.enum(['decrypted', 'excluded']).optional(),
    note: text(1000).optional(),
    /** Profile fields of the exporting account; id, email and role are not imported. */
    account: z
      .object({
        displayName: z.string().trim().max(60).nullish(),
        phone: z
          .string()
          .regex(/^\+?\d{7,15}$/)
          .nullish(),
      })
      .optional(),
    trustedContacts: rows(trustedContact),
    emergencyEvents: rows(emergencyEvent),
    journeys: rows(journey),
    journeyContacts: rows(journeyContact),
    checkIns: rows(checkIn),
    incidents: rows(incident),
    attachments: rows(attachmentInfo),
    cycleRecords: rows(cycleRecord),
    aiMemory: rows(aiMemoryItem),
    conversations: rows(conversation),
    messages: rows(message),
    consentRecords: rows(consentRecord),
    local: localDataSchema.optional(),
  })
  .superRefine((f, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    for (const key of ['trustedContacts', 'emergencyEvents', 'journeys', 'checkIns', 'incidents', 'cycleRecords', 'aiMemory', 'conversations', 'messages'] as const) {
      if (duplicates(f[key])) bad(key, 'duplicate_id');
    }
    if (f.trustedContacts.filter((c) => c.isPrimary).length > 1) bad('trustedContacts', 'multiple_primary');
    const contactIds = new Set(f.trustedContacts.map((c) => c.id));
    const journeyIds = new Set(f.journeys.map((j) => j.id));
    const convIds = new Set(f.conversations.map((c) => c.id));
    if (f.journeyContacts.some((j) => !journeyIds.has(j.journeyId) || !contactIds.has(j.contactId))) bad('journeyContacts', 'unknown_reference');
    if (f.checkIns.some((c) => !journeyIds.has(c.journeyId))) bad('checkIns', 'unknown_reference');
    if (f.messages.some((m) => !convIds.has(m.conversationId))) bad('messages', 'unknown_reference');
    if (f.source === 'local' && !f.local) bad('local', 'required');
    if (f.local) {
      for (const key of ['contacts', 'sosRecords', 'journeys', 'safePlaces', 'incidentReports'] as const) {
        if (duplicates(f.local[key])) bad(`local.${key}`, 'duplicate_id');
      }
      if (f.local.contacts.filter((c) => c.isPrimary).length > 1) bad('local.contacts', 'multiple_primary');
    }
  });

export type ExportFile = z.infer<typeof exportFileSchema>;

export type ParseExportResult =
  | { ok: true; file: ExportFile }
  | { ok: false; reason: 'not_json' | 'not_sheguard_export' | 'unsupported_version' | 'invalid'; fields?: Record<string, string> };

/** Validates an already-parsed JSON value. Foreign or malformed files are rejected, never partially accepted. */
export function parseExportFile(value: unknown): ParseExportResult {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, reason: 'not_sheguard_export' };
  const v = value as Record<string, unknown>;
  if (v.format !== EXPORT_FORMAT) return { ok: false, reason: 'not_sheguard_export' };
  if (v.formatVersion !== EXPORT_FORMAT_VERSION) return { ok: false, reason: 'unsupported_version' };
  const result = exportFileSchema.safeParse(value);
  if (result.success) return { ok: true, file: result.data };
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.slice(0, 2).map(String).join('.') || '_';
    if (!(key in fields) && Object.keys(fields).length < 10) fields[key] = issue.code === 'custom' ? issue.message : 'invalid_value';
  }
  return { ok: false, reason: 'invalid', fields };
}

export const SERVER_SECTIONS = [
  'trustedContacts',
  'emergencyEvents',
  'journeys',
  'checkIns',
  'incidents',
  'cycleRecords',
  'aiMemory',
  'conversations',
  'messages',
  'consentRecords',
] as const;
export type ServerSection = (typeof SERVER_SECTIONS)[number];

/** Row counts per section, for the import preview. Counts the file, not what will be accepted. */
export function countSections(file: ExportFile): { section: string; count: number }[] {
  if (file.source === 'local' && file.local) {
    return (Object.keys(file.local) as (keyof LocalData)[]).map((k) => ({ section: k, count: file.local![k].length }));
  }
  return SERVER_SECTIONS.map((k) => ({ section: k, count: file[k].length }));
}
