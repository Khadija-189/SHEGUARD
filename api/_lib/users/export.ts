import type { Request, Response } from 'express';
import { eq, inArray } from 'drizzle-orm';
import {
  aiMemory,
  attachments,
  checkIns,
  journeyContacts,
  consentRecords,
  conversations,
  cycleRecords,
  emergencyEvents,
  incidents,
  journeys,
  messages,
  notificationDeliveries,
  subscriptions,
  supportTickets,
  trustedContacts,
  usageCounters,
  users,
} from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import { decryptField } from '../crypto.js';
import { decryptForExport, fieldAad } from './fieldAad.js';
import { EXPORT_FORMAT, EXPORT_FORMAT_VERSION } from '../../../src/shared/exportFormat.js';
import { getApiDb } from '../db.js';
import { rateLimit } from '../rateLimit.js';
import { requireSession } from '../session.js';

function encryptionAvailable(): boolean {
  try {
    decryptField(new Uint8Array(0));
  } catch (e) {
    // A DecryptionError means the key loaded fine; EncryptionNotConfiguredError means it did not.
    return (e as Error).name === 'DecryptionError';
  }
  return true;
}

type Enc = Uint8Array | null | undefined;

/** Decrypts one field, or returns null if it is absent, encryption is off, or it cannot be decrypted. */
function dec(canDecrypt: boolean, data: Enc, aad: string): string | null {
  return canDecrypt ? decryptForExport(data, aad) : null;
}

/**
 * GET /api/users/export: every row the user owns, as JSON in the documented `sheguard-export` v1 format
 * (src/shared/exportFormat.ts). Never includes hashes, tokens or sessions. Attachment metadata is listed,
 * attachment files are not included.
 */
export async function exportHandler(req: Request, res: Response): Promise<void> {
  const db = await getApiDb();
  const auth = await requireSession(req, { db });
  res.setHeader('Cache-Control', 'no-store');
  if (!auth.ok) {
    res.status(auth.status).json(auth.body);
    return;
  }
  const limit = await rateLimit(req, 'default', db);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ error: 'rate_limited' });
    return;
  }
  const userId = auth.user.id;
  const canDecrypt = encryptionAvailable();

  const [account] = await db
    .select({ id: users.id, email: users.email, displayName: users.displayName, phone: users.phone, role: users.role, emailVerifiedAt: users.emailVerifiedAt, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  const contacts = await db.select().from(trustedContacts).where(eq(trustedContacts.userId, userId));
  const convs = await db.select().from(conversations).where(eq(conversations.userId, userId));
  const msgs = convs.length
    ? await db
        .select()
        .from(messages)
        .where(inArray(messages.conversationId, convs.map((c) => c.id)))
    : [];
  const memory = await db.select().from(aiMemory).where(eq(aiMemory.userId, userId));
  const cycles = await db.select().from(cycleRecords).where(eq(cycleRecords.userId, userId));
  const events = await db.select().from(emergencyEvents).where(eq(emergencyEvents.userId, userId));
  const trips = await db.select().from(journeys).where(eq(journeys.userId, userId));
  const tripIds = trips.map((j) => j.id);
  const checks = tripIds.length ? await db.select().from(checkIns).where(inArray(checkIns.journeyId, tripIds)) : [];
  const contactIds = contacts.map((c) => c.id);
  const deliveries = contactIds.length
    ? await db.select().from(notificationDeliveries).where(inArray(notificationDeliveries.contactId, contactIds))
    : [];
  const tripLinks = tripIds.length
    ? await db.select().from(journeyContacts).where(inArray(journeyContacts.journeyId, tripIds))
    : [];
  const incs = await db.select().from(incidents).where(eq(incidents.userId, userId));
  const files = incs.length
    ? await db
        .select()
        .from(attachments)
        .where(inArray(attachments.incidentId, incs.map((i) => i.id)))
    : [];
  const consents = await db.select().from(consentRecords).where(eq(consentRecords.userId, userId));
  const tickets = await db.select().from(supportTickets).where(eq(supportTickets.userId, userId));
  const subs = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  const counters = await db.select().from(usageCounters).where(eq(usageCounters.userId, userId));

  const body = {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    source: 'server' as const,
    exportedAt: new Date().toISOString(),
    encryptedFields: canDecrypt ? 'decrypted' : 'excluded',
    note: canDecrypt
      ? 'Encrypted fields were decrypted for this export.'
      : 'Encrypted fields (message text, AI memory, cycle symptoms/notes, incident descriptions/notes, SOS messages) are excluded because encryption is not configured on this server.',
    account,
    trustedContacts: contacts,
    conversations: convs,
    messages: msgs.map(({ contentEnc, ...m }) => ({
      ...m,
      content: dec(canDecrypt, contentEnc, fieldAad.messageContent(userId)),
    })),
    aiMemory: memory.map(({ contentEnc, ...m }) => ({
      ...m,
      content: dec(canDecrypt, contentEnc, fieldAad.memoryContent(userId)),
    })),
    cycleRecords: cycles.map(({ symptomsEnc, notesEnc, ...c }) => ({
      ...c,
      symptoms: dec(canDecrypt, symptomsEnc, fieldAad.cycleSymptoms(userId)),
      notes: dec(canDecrypt, notesEnc, fieldAad.cycleNotes(userId)),
    })),
    emergencyEvents: events.map(({ messageEnc, ...e }) => ({
      ...e,
      message: dec(canDecrypt, messageEnc, fieldAad.emergencyMessage(userId)),
    })),
    journeys: trips,
    journeyContacts: tripLinks,
    checkIns: checks,
    notificationDeliveries: deliveries,
    incidents: incs.map(({ descriptionEnc, notesEnc, ...i }) => ({
      ...i,
      description: dec(canDecrypt, descriptionEnc, fieldAad.incidentDescription(userId)),
      notes: dec(canDecrypt, notesEnc, fieldAad.incidentNotes(userId)),
    })),
    attachments: files,
    consentRecords: consents,
    supportTickets: tickets,
    subscriptions: subs,
    usageCounters: counters,
  };

  await writeAuditLog(userId, 'user.export', 'user', userId, { result: 'success' }, db);
  res.setHeader('Content-Disposition', 'attachment; filename="sheguard-data-export.json"');
  res.json(body);
}
