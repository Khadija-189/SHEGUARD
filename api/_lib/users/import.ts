import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import {
  aiMemory,
  checkIns,
  consentRecords,
  conversations,
  cycleRecords,
  emergencyEvents,
  incidents,
  journeyContacts,
  journeys,
  messages,
  trustedContacts,
  users,
} from '../../../db/schema.js';
import { parseExportFile, type ExportFile } from '../../../src/shared/exportFormat.js';
import { writeAuditLog } from '../audit.js';
import { EncryptionNotConfiguredError, encryptField } from '../crypto.js';
import { authorize } from '../ownedRoute.js';
import { fieldAad } from './fieldAad.js';

/** Largest accepted request body for POST /api/users/import (the global JSON limit is smaller). */
export const IMPORT_BODY_LIMIT = '2mb';

export interface ImportCounts {
  trustedContacts: number;
  emergencyEvents: number;
  journeys: number;
  checkIns: number;
  incidents: number;
  cycleRecords: number;
  aiMemory: number;
  conversations: number;
  messages: number;
  consentRecords: number;
}

export interface ImportReport {
  imported: ImportCounts;
  /** Rows left out, with the count per section. Nothing is skipped silently. */
  skipped: Partial<Record<keyof ImportCounts, number>>;
  /** Machine codes for rows that were imported in a safer form than the file had them. */
  adjusted: string[];
}

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert'];

export interface ImportPlan {
  contacts: Insert<typeof trustedContacts>[];
  events: Insert<typeof emergencyEvents>[];
  journeys: Insert<typeof journeys>[];
  journeyContacts: Insert<typeof journeyContacts>[];
  checkIns: Insert<typeof checkIns>[];
  incidents: Insert<typeof incidents>[];
  cycles: Insert<typeof cycleRecords>[];
  memory: Insert<typeof aiMemory>[];
  conversations: Insert<typeof conversations>[];
  messages: Insert<typeof messages>[];
  consents: Insert<typeof consentRecords>[];
  report: ImportReport;
}

const toDate = (v: string | null | undefined): Date | null => (v ? new Date(v) : null);

/**
 * Turns a validated export file into rows for `userId`. Pure apart from id generation and encryption.
 *
 * Trust rules: no id, owner or server-managed field from the file is used. Every row gets a new uuid and
 * `userId`; references between rows are re-pointed through an old-id -> new-id map. Contacts come in
 * unverified. Provider delivery receipts are not importable. Journeys that were planned/active are
 * imported as cancelled without a missed-check-in deadline and their pending check-ins are dropped, so
 * an import can never cause a live alert.
 */
export function buildImportPlan(file: ExportFile, userId: string): ImportPlan {
  const skipped: ImportReport['skipped'] = {};
  const adjusted = new Set<string>();
  const skip = (k: keyof ImportCounts, n = 1) => {
    skipped[k] = (skipped[k] ?? 0) + n;
  };

  const contactIds = new Map<string, string>();
  const contacts = file.trustedContacts.map((c) => {
    const id = randomUUID();
    contactIds.set(c.id, id);
    return {
      id,
      userId,
      name: c.name,
      phone: c.phone,
      email: c.email ? c.email.toLowerCase() : null,
      isPrimary: c.isPrimary,
      notifySos: c.notifySos,
      notifyJourney: c.notifyJourney,
      notifyCheckin: c.notifyCheckin,
      disabled: c.disabled,
      verificationState: 'unverified',
    };
  });
  if (contacts.length) adjusted.add('contacts_unverified');

  const events = file.emergencyEvents.map((e) => {
    const mapped = e.contactIds.map((c) => contactIds.get(c)).filter((c): c is string => !!c);
    if (mapped.length !== e.contactIds.length) adjusted.add('event_contact_refs_dropped');
    const delivery = e.mode === 'real' && e.deliveryStatus === 'prepared' ? 'prepared' : 'not_attempted';
    if (delivery !== e.deliveryStatus) adjusted.add('delivery_status_reset');
    return {
      id: randomUUID(),
      userId,
      mode: e.mode,
      locationConsent: e.locationConsent,
      lat: e.locationConsent ? (e.lat ?? null) : null,
      lng: e.locationConsent ? (e.lng ?? null) : null,
      messageEnc: e.message ? encryptField(e.message, fieldAad.emergencyMessage(userId)) : null,
      contactIds: mapped,
      status: e.status,
      deliveryStatus: delivery,
      ...(e.createdAt ? { createdAt: new Date(e.createdAt) } : {}),
    };
  });

  const journeyIds = new Map<string, string>();
  const trips = file.journeys.map((j) => {
    const id = randomUUID();
    journeyIds.set(j.id, id);
    const live = j.status === 'planned' || j.status === 'active';
    if (live) adjusted.add('live_journeys_cancelled');
    return {
      id,
      userId,
      startText: j.startText,
      destinationText: j.destinationText,
      eta: new Date(j.eta),
      status: live ? 'cancelled' : j.status,
      shareConsent: j.shareConsent,
      checkInIntervalMinutes: j.checkInIntervalMinutes ?? null,
      missedCheckinDeadline: live ? null : toDate(j.missedCheckinDeadline),
      arrivedAt: toDate(j.arrivedAt),
      ...(j.createdAt ? { createdAt: new Date(j.createdAt) } : {}),
    };
  });

  const seenLinks = new Set<string>();
  const links: Insert<typeof journeyContacts>[] = [];
  for (const l of file.journeyContacts) {
    const journeyId = journeyIds.get(l.journeyId);
    const contactId = contactIds.get(l.contactId);
    if (!journeyId || !contactId || seenLinks.has(`${journeyId}:${contactId}`)) continue;
    seenLinks.add(`${journeyId}:${contactId}`);
    links.push({ journeyId, contactId });
  }

  const checks: Insert<typeof checkIns>[] = [];
  for (const c of file.checkIns) {
    const journeyId = journeyIds.get(c.journeyId);
    if (!journeyId) continue;
    if (c.status === 'pending') {
      skip('checkIns');
      continue;
    }
    checks.push({ id: randomUUID(), journeyId, dueAt: new Date(c.dueAt), confirmedAt: toDate(c.confirmedAt), status: c.status });
  }

  const incs: Insert<typeof incidents>[] = [];
  for (const i of file.incidents) {
    if (!i.description) {
      skip('incidents');
      continue;
    }
    incs.push({
      id: randomUUID(),
      userId,
      category: i.category,
      occurredAt: new Date(i.occurredAt),
      descriptionEnc: encryptField(i.description, fieldAad.incidentDescription(userId)),
      notesEnc: i.notes ? encryptField(i.notes, fieldAad.incidentNotes(userId)) : null,
    });
  }

  const cycles = file.cycleRecords.map((c) => ({
    id: randomUUID(),
    userId,
    startDate: c.startDate,
    endDate: c.endDate ?? null,
    symptomsEnc: c.symptoms ? encryptField(c.symptoms, fieldAad.cycleSymptoms(userId)) : null,
    notesEnc: c.notes ? encryptField(c.notes, fieldAad.cycleNotes(userId)) : null,
  }));

  const memory: Insert<typeof aiMemory>[] = [];
  for (const m of file.aiMemory) {
    if (!m.content) {
      skip('aiMemory');
      continue;
    }
    memory.push({
      id: randomUUID(),
      userId,
      contentEnc: encryptField(m.content, fieldAad.memoryContent(userId)),
      approvedAt: toDate(m.approvedAt),
      ...(m.createdAt ? { createdAt: new Date(m.createdAt) } : {}),
    });
  }

  const convIds = new Map<string, string>();
  const convs = file.conversations.map((c) => {
    const id = randomUUID();
    convIds.set(c.id, id);
    return { id, userId, title: c.title, ...(c.createdAt ? { createdAt: new Date(c.createdAt) } : {}) };
  });
  const msgs: Insert<typeof messages>[] = [];
  for (const m of file.messages) {
    const conversationId = convIds.get(m.conversationId);
    if (!conversationId) continue;
    if (!m.content) {
      skip('messages');
      continue;
    }
    msgs.push({
      id: randomUUID(),
      conversationId,
      role: m.role,
      contentEnc: encryptField(m.content, fieldAad.messageContent(userId)),
      source: m.source,
      ...(m.createdAt ? { createdAt: new Date(m.createdAt) } : {}),
    });
  }

  // Privacy: consent is never restored as granted from a file. History is kept as 'revoked' so the
  // user must grant each purpose afresh.
  const seenConsent = new Set<string>();
  const consents: Insert<typeof consentRecords>[] = [];
  for (const c of file.consentRecords) {
    const key = `${c.purpose}@${new Date(c.createdAt).getTime()}`;
    if (seenConsent.has(key)) {
      skip('consentRecords');
      continue;
    }
    seenConsent.add(key);
    consents.push({ id: randomUUID(), userId, purpose: c.purpose, state: 'revoked', policyVersion: c.policyVersion, createdAt: new Date(c.createdAt) });
  }

  if (skipped.incidents || skipped.aiMemory || skipped.messages) adjusted.add('rows_without_text_skipped');

  return {
    contacts,
    events,
    journeys: trips,
    journeyContacts: links,
    checkIns: checks,
    incidents: incs,
    cycles,
    memory,
    conversations: convs,
    messages: msgs,
    consents,
    report: {
      imported: {
        trustedContacts: contacts.length,
        emergencyEvents: events.length,
        journeys: trips.length,
        checkIns: checks.length,
        incidents: incs.length,
        cycleRecords: cycles.length,
        aiMemory: memory.length,
        conversations: convs.length,
        messages: msgs.length,
        consentRecords: consents.length,
      },
      skipped,
      adjusted: [...adjusted],
    },
  };
}

class AccountNotEmptyError extends Error {
  constructor(readonly sections: string[]) {
    super('account_not_empty');
  }
}

const CHUNK = 500;
async function insertChunks<T>(rows: T[], insert: (chunk: T[]) => PromiseLike<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) await insert(rows.slice(i, i + CHUNK));
}

/**
 * POST /api/users/import. Session + CSRF + rate limit. Body: a `sheguard-export` v1 file with
 * `source: "server"`. Only into an EMPTY account (409 account_not_empty). All-or-nothing in one transaction.
 */
export async function importHandler(req: Request, res: Response): Promise<void> {
  const ctx = await authorize(req, res, { write: true, route: 'import' });
  if (!ctx) return;
  const { db, user } = ctx;

  const parsed = parseExportFile(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: 'invalid_export_file', reason: parsed.reason, ...(parsed.fields ? { fields: parsed.fields } : {}) });
    return;
  }
  if (parsed.file.source !== 'server') {
    res.status(400).json({ error: 'unsupported_source', reason: 'local_file' });
    return;
  }

  let plan: ImportPlan;
  try {
    plan = buildImportPlan(parsed.file, user.id);
  } catch (e) {
    if (e instanceof EncryptionNotConfiguredError) {
      res.status(503).json({ error: 'encryption_not_configured' });
      return;
    }
    throw e;
  }

  try {
    await db.transaction(async (tx) => {
      // Serialize concurrent imports for this user, then check emptiness inside the same transaction.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
      const tables = [
        ['trustedContacts', trustedContacts, trustedContacts.userId],
        ['emergencyEvents', emergencyEvents, emergencyEvents.userId],
        ['journeys', journeys, journeys.userId],
        ['incidents', incidents, incidents.userId],
        ['cycleRecords', cycleRecords, cycleRecords.userId],
        ['aiMemory', aiMemory, aiMemory.userId],
        ['conversations', conversations, conversations.userId],
        ['consentRecords', consentRecords, consentRecords.userId],
      ] as const;
      const nonEmpty: string[] = [];
      for (const [name, table, col] of tables) {
        const found = await tx.select({ id: table.id }).from(table).where(eq(col, user.id)).limit(1);
        if (found.length) nonEmpty.push(name);
      }
      if (nonEmpty.length) throw new AccountNotEmptyError(nonEmpty);

      await insertChunks(plan.contacts, (c) => tx.insert(trustedContacts).values(c));
      await insertChunks(plan.events, (c) => tx.insert(emergencyEvents).values(c));
      await insertChunks(plan.journeys, (c) => tx.insert(journeys).values(c));
      await insertChunks(plan.journeyContacts, (c) => tx.insert(journeyContacts).values(c));
      await insertChunks(plan.checkIns, (c) => tx.insert(checkIns).values(c));
      await insertChunks(plan.incidents, (c) => tx.insert(incidents).values(c));
      await insertChunks(plan.cycles, (c) => tx.insert(cycleRecords).values(c));
      await insertChunks(plan.memory, (c) => tx.insert(aiMemory).values(c));
      await insertChunks(plan.conversations, (c) => tx.insert(conversations).values(c));
      await insertChunks(plan.messages, (c) => tx.insert(messages).values(c));
      await insertChunks(plan.consents, (c) => tx.insert(consentRecords).values(c));
      // Profile fields only fill blanks: an existing display name or phone is never overwritten by a file.
      const [current] = await tx.select({ displayName: users.displayName, phone: users.phone }).from(users).where(eq(users.id, user.id));
      const account = parsed.file.account;
      const profile: Partial<typeof users.$inferInsert> = {};
      if (!current?.displayName && account?.displayName) profile.displayName = account.displayName;
      if (!current?.phone && account?.phone) profile.phone = account.phone;
      if (Object.keys(profile).length) await tx.update(users).set(profile).where(eq(users.id, user.id));
    });
  } catch (e) {
    if (e instanceof AccountNotEmptyError) {
      await writeAuditLog(user.id, 'user.import', 'user', user.id, { result: 'failure', reason: 'account_not_empty' }, db);
      res.status(409).json({ error: 'account_not_empty', sections: e.sections });
      return;
    }
    throw e;
  }

  const total = Object.values(plan.report.imported).reduce((a, b) => a + b, 0);
  await writeAuditLog(user.id, 'user.import', 'user', user.id, { result: 'success', count: total }, db);
  res.status(201).json({ ok: true, ...plan.report });
}

/** Maps a body-parser size error on the import route to a specific 413 instead of the generic one. */
export function importBodyErrorHandler(err: { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction): void {
  if (err.status === 413 || err.type === 'entity.too.large') {
    res.status(413).json({ error: 'payload_too_large' });
    return;
  }
  next(err);
}
