import { getAllRecords } from '../store/db';
import { getItem, removeItem, setItem } from '../store/localStorage';
import {
  enqueue,
  getServerId,
  listQueue,
  processQueue,
  removeEntityFromQueue,
  setSendHold,
  type SyncEntityType,
} from './syncService';

/**
 * First-sign-in import of on-device data into the account.
 *
 * - Nothing that existed on the device before the account was first seen here is uploaded until the user
 *   confirms. A send hold in the sync queue keeps those records `pending` (not sent) until then.
 * - The choice is stored per account under `sheguard.import.<userId>`, so "Clear all data" removes it.
 * - Import goes through the normal Sync_Queue, so errors and retries appear in the existing sync panel.
 * - SOS test records are never imported as events. Safe places have no account storage and stay on the device.
 * - Coordinates are sent by the existing SOS sender only when they were captured with the original record.
 */

export type ImportDecision = 'undecided' | 'not_now' | 'local_only' | 'imported';

interface ImportFlag {
  decision: ImportDecision;
  firstSeenAt: string;
  decidedAt?: string;
  /** Entity keys (`type:id`) that were on the device and not yet synced when the account was first seen. */
  preexisting: string[];
  /** Entity keys that must never be uploaded (SOS test records). */
  neverImport: string[];
}

export interface LocalDataCounts {
  contacts: number;
  sos: number;
  journeys: number;
  incidents: number;
  /** Not importable (no account storage); stay on this device. */
  safePlaces: number;
  /** SOS test records, never imported. */
  sosTests: number;
  /** Total of importable records. */
  total: number;
}

export const importFlagKey = (userId: string) => `sheguard.import.${userId}`;
const entityKey = (type: SyncEntityType, id: string) => `${type}:${id}`;

function readFlag(userId: string): ImportFlag | null {
  return getItem<ImportFlag | null>(importFlagKey(userId), null);
}
function writeFlag(userId: string, flag: ImportFlag): void {
  setItem(importFlagKey(userId), flag);
}

export function getImportDecision(userId: string): ImportDecision | null {
  return readFlag(userId)?.decision ?? null;
}

interface Unsynced {
  contacts: string[];
  sos: string[];
  sosTests: string[];
  journeys: string[];
  incidents: string[];
  safePlaces: string[];
}

async function unmapped(type: SyncEntityType, ids: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const id of ids) if (!(await getServerId(type, id))) out.push(id);
  return out;
}

async function collectUnsynced(): Promise<Unsynced> {
  const [contacts, sosRecords, journeys, incidents, safePlaces] = await Promise.all([
    getAllRecords('contacts'),
    getAllRecords('sosRecords'),
    getAllRecords('journeys'),
    getAllRecords('incidentReports'),
    getAllRecords('safePlaces'),
  ]);
  // Real alerts sent through the SOS outbox (`alert` set) reach the server on their own and are never imported.
  const real = sosRecords.filter((r) => r.status !== 'test' && !r.alert);
  return {
    contacts: await unmapped('contact', contacts.map((c) => c.id)),
    sos: await unmapped('sos', real.map((r) => r.id)),
    sosTests: sosRecords.filter((r) => r.status === 'test').map((r) => r.id),
    journeys: await unmapped('journey', journeys.map((j) => j.id)),
    incidents: await unmapped('incident', incidents.map((i) => i.id)),
    safePlaces: safePlaces.map((p) => p.id),
  };
}

/** Counts of on-device records that are not yet in the account, per category. */
export async function detectLocalData(onlyKeys?: ReadonlySet<string>): Promise<LocalDataCounts> {
  const raw = await collectUnsynced();
  // Records created after the account was first seen on this device sync on their own; only older ones need a question.
  const pick = (type: SyncEntityType, ids: string[]) => (onlyKeys ? ids.filter((id) => onlyKeys.has(entityKey(type, id))) : ids);
  const u: Unsynced = {
    contacts: pick('contact', raw.contacts),
    sos: pick('sos', raw.sos),
    sosTests: raw.sosTests,
    journeys: pick('journey', raw.journeys),
    incidents: pick('incident', raw.incidents),
    safePlaces: raw.safePlaces,
  };
  const total = u.contacts.length + u.sos.length + u.journeys.length + u.incidents.length;
  return {
    contacts: u.contacts.length,
    sos: u.sos.length,
    journeys: u.journeys.length,
    incidents: u.incidents.length,
    safePlaces: u.safePlaces.length,
    sosTests: u.sosTests.length,
    total,
  };
}

let activeUser: string | null = null;
let ready: Promise<void> = Promise.resolve();

/**
 * Call as soon as a signed-in user is known (before the queue is processed). Installs the send hold
 * synchronously, then records which local entities pre-date the account on this device.
 */
export function beginAccountSession(userId: string): Promise<void> {
  activeUser = userId;
  setSendHold(async (rec) => {
    await ready;
    const uid = activeUser;
    if (!uid) return false;
    const flag = readFlag(uid);
    if (!flag) return false;
    const key = entityKey(rec.entityType, rec.entityId);
    if (flag.neverImport.includes(key)) return true;
    return flag.decision !== 'imported' && flag.preexisting.includes(key);
  });
  ready = (async () => {
    if (readFlag(userId)) return;
    const u = await collectUnsynced();
    writeFlag(userId, {
      decision: 'undecided',
      firstSeenAt: new Date().toISOString(),
      preexisting: [
        ...u.contacts.map((id) => entityKey('contact', id)),
        ...u.sos.map((id) => entityKey('sos', id)),
        ...u.journeys.map((id) => entityKey('journey', id)),
        ...u.incidents.map((id) => entityKey('incident', id)),
        ...u.safePlaces.map((id) => entityKey('safePlace', id)),
        ...u.sosTests.map((id) => entityKey('sos', id)),
      ],
      neverImport: u.sosTests.map((id) => entityKey('sos', id)),
    });
  })();
  return ready;
}

/** Call on sign-out so the hold does not apply to the next account before it is initialised. */
export function endAccountSession(): void {
  activeUser = null;
  setSendHold(null);
}

/** Whether the confirmation modal should be offered (decision pending and there is data to import). */
export async function shouldPromptImport(userId: string): Promise<LocalDataCounts | null> {
  await ready;
  const decision = getImportDecision(userId);
  if (decision !== 'undecided' && decision !== 'not_now') return null;
  const flag = readFlag(userId);
  const counts = await detectLocalData(new Set(flag?.preexisting ?? []));
  return counts.total > 0 ? counts : null;
}

/** "Not now": nothing is sent; the user is asked again next time. */
export function deferImport(userId: string): void {
  const flag = readFlag(userId);
  if (flag && flag.decision !== 'imported' && flag.decision !== 'local_only') writeFlag(userId, { ...flag, decision: 'not_now', decidedAt: new Date().toISOString() });
}

/** "Keep local only": never ask again; pre-existing records are never uploaded. */
export function keepLocalOnly(userId: string): void {
  const flag = readFlag(userId);
  if (flag && flag.decision !== 'imported') writeFlag(userId, { ...flag, decision: 'local_only', decidedAt: new Date().toISOString() });
}

export interface ImportResult {
  ok: boolean;
  /** Records newly added to the sync queue by this call. */
  enqueued: number;
}

const inflight = new Map<string, Promise<ImportResult>>();
const pause = () => new Promise<void>((r) => setTimeout(r, 2));

/** Confirmed import. Idempotent: records already mapped or already queued are not queued again. */
export function confirmImport(userId: string): Promise<ImportResult> {
  const existing = inflight.get(userId);
  if (existing) return existing;
  const run = doImport(userId).finally(() => inflight.delete(userId));
  inflight.set(userId, run);
  return run;
}

async function doImport(userId: string): Promise<ImportResult> {
  await ready;
  const flag = readFlag(userId);
  if (!flag || flag.decision === 'imported') return { ok: true, enqueued: 0 };
  if (flag.decision === 'local_only') return { ok: false, enqueued: 0 };

  const u = await collectUnsynced();
  const queued = new Set(
    (await listQueue()).filter((r) => r.status !== 'synced' && r.operation !== 'delete').map((r) => entityKey(r.entityType, r.entityId)),
  );
  let enqueued = 0;
  let failed = false;
  const groups: Array<[SyncEntityType, string[]]> = [
    ['contact', u.contacts],
    ['journey', u.journeys],
    ['sos', u.sos],
    ['incident', u.incidents],
  ];
  for (const [type, ids] of groups) {
    for (const id of ids) {
      if (queued.has(entityKey(type, id))) continue;
      const rec = await enqueue(type, id, 'create');
      if (rec) enqueued += 1;
      else failed = true;
    }
    if (ids.length) await pause(); // keep createdAt ordered: contacts first so later records can reference them
  }
  // Test SOS records are never uploaded; drop any queued copy (the local record stays).
  for (const id of u.sosTests) await removeEntityFromQueue('sos', id);
  if (failed) return { ok: false, enqueued };

  writeFlag(userId, { ...flag, decision: 'imported', decidedAt: new Date().toISOString() });
  // A run started by enqueue() may still be holding these records; run again once it has finished.
  void processQueue()
    .then(() => processQueue({ force: true }))
    .catch(() => undefined);
  return { ok: true, enqueued };
}

/** Test helper. */
export function resetImportStateForTests(): void {
  activeUser = null;
  ready = Promise.resolve();
  setSendHold(null);
}

export function clearImportFlag(userId: string): void {
  removeItem(importFlagKey(userId));
}
