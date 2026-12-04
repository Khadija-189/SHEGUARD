import { deleteRecord, getAllRecords, getRecord, putRecord } from '../store/db';
import type { SyncIdMapRecord, SyncQueueRecord } from '../types';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, describeApiError, type ApiClientResult, type ApiError } from './apiClient';
import { fetchHealth } from './healthService';

/**
 * Sync_Queue. Every local write inserts a `pending` record. Records are sent to the account API
 * (`/api/contacts`, `/api/sos`, `/api/journeys`, `/api/incidents`, `/api/users/consents`) only when the
 * user is signed in AND the backend reports its database as configured. Otherwise data stays local only.
 *
 * - `synced` is set only after a 2xx response; it means "backend acknowledged the record". It never means
 *   a message, call or share reached a person. The client never sets a delivery status above `prepared`.
 * - 4xx rejections (validation, conflict, not found) become `error` with `lastError`; the user can retry or
 *   delete the record.
 * - 401 pauses the whole queue until the user signs in again.
 * - 5xx, 429 and network failures keep the record `pending` and retry later with exponential backoff.
 * - Records leave the queue only by success-and-user-delete or explicit user deletion (or when there is
 *   nothing left to send, e.g. a delete for something that was never synced).
 */

export type SyncEntityType = SyncQueueRecord['entityType'];
export type SyncOperation = SyncQueueRecord['operation'];

/** Presentation state: "local only" when sync is not available (signed out / no backend). */
export type SyncDisplayStatus = 'local-only' | 'pending' | 'error' | 'synced';

/**
 * Why sync is (not) running.
 * - `unknown`: not checked yet (treated as local only).
 * - `local-only-backend`: backend unreachable-as-configured, i.e. no database configured.
 * - `signed-out`: backend is configured but nobody is signed in; nothing is sent.
 * - `paused-sign-in`: a request returned 401 mid-queue; queue paused until sign-in.
 * - `offline` / `unreachable`: signed in earlier, but the network or server is not reachable now.
 * - `active`: signed in and backend configured.
 */
export type SyncMode = 'unknown' | 'local-only-backend' | 'signed-out' | 'paused-sign-in' | 'offline' | 'unreachable' | 'active';

const BACKOFF_BASE_MS = 5000;
const BACKOFF_MAX_MS = 5 * 60 * 1000;

// --- mode / availability state ---------------------------------------------------------
let mode: SyncMode = 'unknown';
/** True after a successful gate check; stays true while merely offline, false when signed out / no backend. */
let available = false;

export function getSyncMode(): SyncMode {
  return mode;
}

/** Whether queued records are expected to reach the backend (signed in and backend configured). */
export function isSyncAvailable(): boolean {
  return available;
}

function setMode(next: SyncMode): void {
  const nextAvailable =
    next === 'active' ? true : next === 'offline' || next === 'unreachable' ? available : false;
  const changed = next !== mode || nextAvailable !== available;
  mode = next;
  available = nextAvailable;
  if (changed) notifyChange();
}

/** One-line explanation of the current mode, for the UI. Never claims delivery to a person. */
export function describeSyncMode(m: SyncMode = mode): string {
  switch (m) {
    case 'active':
      return 'Signed in. Records stay pending until the backend acknowledges them. Sync does not mean any message was delivered to a person.';
    case 'signed-out':
      return 'Local-only mode: you are not signed in, so records are saved on this device only and nothing is sent.';
    case 'paused-sign-in':
      return 'Sync is paused because your session expired. Sign in again to resume. Your records are still saved on this device.';
    case 'local-only-backend':
      return 'Local-only mode: the backend has no database configured, so records are saved on this device only (local only).';
    case 'offline':
      return 'You are offline. Records are kept on this device and will be retried when you are back online.';
    case 'unreachable':
      return 'The server could not be reached. Records are kept on this device and will be retried.';
    default:
      return 'Records are saved on this device. Sync starts only when you are signed in and the backend is configured (local only until then).';
  }
}

/** Display state of a record: never "synced" unless the stored status is `synced`. */
export function displayStatus(record: SyncQueueRecord, syncAvailable: boolean = available): SyncDisplayStatus {
  if (record.status === 'synced') return 'synced';
  if (record.status === 'error') return 'error';
  return syncAvailable ? 'pending' : 'local-only';
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `q_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** Insert a `pending` record for a local write. Never throws into the caller's write path. */
let lastStamp = 0;
/** Strictly increasing ISO timestamps so the queue keeps enqueue order even within one millisecond. */
function nextStamp(): string {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return new Date(lastStamp).toISOString();
}
export async function enqueue(
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncOperation,
  payload?: Record<string, unknown>,
): Promise<SyncQueueRecord | null> {
  const record: SyncQueueRecord = {
    id: newId(),
    entityType,
    entityId,
    operation,
    createdAt: nextStamp(),
    status: 'pending',
    ...(payload ? { payload } : {}),
  };
  try {
    await putRecord('syncQueue', record);
    notifyChange();
    // Already known to be signed in with a configured backend: send soon without waiting for the timer.
    if (available && typeof navigator !== 'undefined' && navigator.onLine !== false) void processQueue().catch(() => undefined);
    return record;
  } catch {
    return null;
  }
}

/** Queue a consent change (purpose + granted/revoked) so it reaches `PUT /api/users/consents` once signed in. */
export function enqueueConsent(purpose: string, granted: boolean, policyVersion: string) {
  return enqueue('consent', purpose, 'update', { purpose, state: granted ? 'granted' : 'revoked', policyVersion });
}

/** All queue records, oldest first. */
export async function listQueue(): Promise<SyncQueueRecord[]> {
  const all = await getAllRecords('syncQueue');
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Latest queue state of one entity: lets a screen tell "saved" from "also in the account". */
export async function entitySyncState(
  entityType: SyncEntityType,
  entityId: string,
): Promise<{ status: 'none' | 'pending' | 'synced' | 'error'; error?: string }> {
  const all = (await listQueue()).filter((r) => r.entityType === entityType && r.entityId === entityId);
  const last = all[all.length - 1];
  if (!last) return { status: 'none' };
  return { status: last.status, ...(last.lastError ? { error: last.lastError } : {}) };
}
/** Remove a record from the queue (explicit user action or Safety_History deletion). */
export async function removeFromQueue(id: string): Promise<void> {
  await deleteRecord('syncQueue', id);
  notifyChange();
}

/** Remove every queue record for an entity (used when the user deletes that entity's history record). */
export async function removeEntityFromQueue(entityType: SyncEntityType, entityId: string): Promise<void> {
  const all = await getAllRecords('syncQueue');
  await Promise.all(
    all.filter((r) => r.entityType === entityType && r.entityId === entityId).map((r) => deleteRecord('syncQueue', r.id)),
  );
  notifyChange();
}

/** Put a rejected record back to `pending` so the next run tries it again (user "Retry"). */
export async function retryRecord(id: string): Promise<void> {
  const current = await getRecord('syncQueue', id);
  if (!current || current.status === 'synced') return;
  const next: SyncQueueRecord = { ...current, status: 'pending' };
  delete next.lastError;
  delete next.attempts;
  delete next.nextAttemptAt;
  await putRecord('syncQueue', next);
  notifyChange();
}

export interface SyncSummary {
  mode: SyncMode;
  /** Signed in and backend configured. */
  available: boolean;
  pending: number;
  error: number;
  synced: number;
  total: number;
}

export async function getSyncSummary(): Promise<SyncSummary> {
  const all = await listQueue();
  const count = (s: SyncQueueRecord['status']) => all.filter((r) => r.status === s).length;
  return { mode, available, pending: count('pending'), error: count('error'), synced: count('synced'), total: all.length };
}

// --- change notification for UI -------------------------------------------------------
const listeners = new Set<() => void>();
export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function notifyChange(): void {
  listeners.forEach((l) => l());
}

// --- id mapping ------------------------------------------------------------------------
const mapKey = (type: SyncEntityType, localId: string) => `${type}:${localId}`;

export function getServerId(type: SyncEntityType, localId: string): Promise<SyncIdMapRecord | undefined> {
  return getRecord('syncIdMap', mapKey(type, localId));
}

async function saveMapping(
  type: SyncEntityType,
  localId: string,
  serverId: string,
  extra: Partial<Pick<SyncIdMapRecord, 'checkInsSent' | 'completed'>> = {},
): Promise<SyncIdMapRecord> {
  const prev = await getServerId(type, localId);
  const rec: SyncIdMapRecord = {
    ...(prev ?? {}),
    key: mapKey(type, localId),
    entityType: type,
    localId,
    serverId,
    ...extra,
    updatedAt: new Date().toISOString(),
  };
  await putRecord('syncIdMap', rec);
  return rec;
}

/** Remember which server record a local record became (used by the SOS outbox, which creates events itself). */
export async function recordServerId(type: SyncEntityType, localId: string, serverId: string): Promise<void> {
  await saveMapping(type, localId, serverId);
}

async function dropMapping(type: SyncEntityType, localId: string): Promise<void> {
  await deleteRecord('syncIdMap', mapKey(type, localId));
}

// --- per-entity senders ------------------------------------------------------------------
/** What to do with the queue record after attempting it. */
type Outcome =
  | { kind: 'synced' }
  /** Nothing to send (entity gone locally, never synced, or no server route); remove the record. */
  | { kind: 'drop' }
  | { kind: 'error'; message: string }
  | { kind: 'transient'; retryAfterSeconds?: number; code: string }
  | { kind: 'unauthenticated' }
  | { kind: 'backend_not_configured' };

function fromError(error: ApiError): Outcome {
  switch (error.kind) {
    case 'unauthenticated':
      return { kind: 'unauthenticated' };
    case 'backend_not_configured':
      return { kind: 'backend_not_configured' };
    case 'network':
    case 'server':
    case 'rate_limited':
    case 'csrf_failed':
      return { kind: 'transient', code: error.code, ...(error.retryAfterSeconds !== undefined ? { retryAfterSeconds: error.retryAfterSeconds } : {}) };
    default:
      return { kind: 'error', message: describeApiError(error) };
  }
}

type Failure = Exclude<Outcome, { kind: 'synced' | 'drop' }>;
function failed<T>(res: ApiClientResult<T>): Failure | null {
  if (res.ok) return null;
  return fromError(res.error) as Failure;
}

function toIso(value: string | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text;
}

async function serverContactIds(localIds: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const id of localIds) {
    const m = await getServerId('contact', id);
    if (m) out.push(m.serverId);
  }
  return out;
}

async function sendContact(rec: SyncQueueRecord): Promise<Outcome> {
  const mapping = await getServerId('contact', rec.entityId);
  if (rec.operation === 'delete') {
    if (!mapping) return { kind: 'drop' };
    const res = await apiDelete(`/api/contacts/${encodeURIComponent(mapping.serverId)}`);
    if (!res.ok && res.error.kind !== 'not_found') return failed(res)!;
    await dropMapping('contact', rec.entityId);
    return { kind: 'synced' };
  }
  const local = await getRecord('contacts', rec.entityId);
  if (!local) return { kind: 'drop' };
  const body = {
    name: local.name,
    phone: local.phone,
    notifySos: local.shareSelected,
    ...(local.isPrimary ? { isPrimary: true } : {}),
  };
  if (mapping) {
    const res = await apiPatch(`/api/contacts/${encodeURIComponent(mapping.serverId)}`, body);
    if (!res.ok) {
      // Server no longer has it: forget the mapping so "Retry" re-creates it.
      if (res.error.kind === 'not_found') await dropMapping('contact', rec.entityId);
      return failed(res)!;
    }
    return { kind: 'synced' };
  }
  const res = await apiPost<{ contact?: { id?: string } }>('/api/contacts', body);
  if (!res.ok) return failed(res)!;
  const serverId = res.data?.contact?.id;
  if (typeof serverId !== 'string') return { kind: 'error', message: 'invalid_server_response' };
  await saveMapping('contact', rec.entityId, serverId);
  return { kind: 'synced' };
}

async function sendSos(rec: SyncQueueRecord): Promise<Outcome> {
  // The server has no update or delete route for SOS events (they are an append-only record), and a
  // provider-reported delivery state can never be set by the client.
  if (rec.operation === 'delete') return { kind: 'drop' };
  const mapping = await getServerId('sos', rec.entityId);
  if (mapping) return { kind: 'drop' };
  const local = await getRecord('sosRecords', rec.entityId);
  if (!local) return { kind: 'drop' };
  const isTest = local.status === 'test';
  // Coordinates are sent only when the SOS run actually captured a location with the user's permission.
  const withLocation = !isTest && local.location !== null;
  const contactIds = isTest ? [] : await serverContactIds(local.recipientContactIds);
  const body = {
    mode: isTest ? 'test' : 'real',
    locationConsent: withLocation,
    ...(withLocation ? { lat: local.location!.lat, lng: local.location!.lng } : {}),
    ...(local.message ? { message: clip(local.message, 2000) } : {}),
    contactIds,
    // deliveryStatus is deliberately omitted: the server stores `not_attempted`; only providers advance it.
  };
  const res = await apiPost<{ event?: { id?: string } }>('/api/sos', body);
  if (!res.ok) return failed(res)!;
  const serverId = res.data?.event?.id;
  if (typeof serverId !== 'string') return { kind: 'error', message: 'invalid_server_response' };
  await saveMapping('sos', rec.entityId, serverId);
  return { kind: 'synced' };
}

async function sendJourney(rec: SyncQueueRecord): Promise<Outcome> {
  let mapping = await getServerId('journey', rec.entityId);
  if (rec.operation === 'delete') {
    if (!mapping) return { kind: 'drop' };
    const res = await apiDelete(`/api/journeys/${encodeURIComponent(mapping.serverId)}`);
    if (!res.ok && res.error.kind !== 'not_found') return failed(res)!;
    await dropMapping('journey', rec.entityId);
    return { kind: 'synced' };
  }
  const local = await getRecord('journeys', rec.entityId);
  if (!local) return { kind: 'drop' };

  if (!mapping) {
    const eta = toIso(`${local.date}T${local.arrivalTime || local.departureTime || '00:00'}`);
    if (!eta) return { kind: 'error', message: 'invalid_local_data (eta)' };
    const body = {
      startText: clip(local.start, 200),
      destinationText: clip(local.destination, 200),
      eta,
      contactIds: local.emergencyContactId ? await serverContactIds([local.emergencyContactId]) : [],
      status: 'active',
      shareConsent: false,
    };
    const res = await apiPost<{ journey?: { id?: string } }>('/api/journeys', body);
    if (!res.ok) return failed(res)!;
    const serverId = res.data?.journey?.id;
    if (typeof serverId !== 'string') return { kind: 'error', message: 'invalid_server_response' };
    mapping = await saveMapping('journey', rec.entityId, serverId, { checkInsSent: 0, completed: false });
  }

  const base = `/api/journeys/${encodeURIComponent(mapping.serverId)}`;
  let sent = mapping.checkInsSent ?? 0;
  while (sent < local.checkIns.length && !mapping.completed) {
    const res = await apiPost(`${base}/checkins`, {});
    if (!res.ok) {
      if (res.error.kind === 'not_found') await dropMapping('journey', rec.entityId);
      return failed(res)!;
    }
    sent += 1;
    mapping = await saveMapping('journey', rec.entityId, mapping.serverId, { checkInsSent: sent });
  }
  if (local.status === 'ended' && !mapping.completed) {
    const res = await apiPatch(base, { status: 'completed' });
    if (!res.ok) {
      if (res.error.kind === 'not_found') await dropMapping('journey', rec.entityId);
      return failed(res)!;
    }
    await saveMapping('journey', rec.entityId, mapping.serverId, { completed: true });
  }
  return { kind: 'synced' };
}

async function sendIncident(rec: SyncQueueRecord): Promise<Outcome> {
  const mapping = await getServerId('incident', rec.entityId);
  if (rec.operation === 'delete') {
    if (!mapping) return { kind: 'drop' };
    const res = await apiDelete(`/api/incidents/${encodeURIComponent(mapping.serverId)}`);
    if (!res.ok && res.error.kind !== 'not_found') return failed(res)!;
    await dropMapping('incident', rec.entityId);
    return { kind: 'synced' };
  }
  const local = await getRecord('incidentReports', rec.entityId);
  if (!local) return { kind: 'drop' };
  // The server has no title/location columns, so they are carried inside the (encrypted) description.
  const parts = [local.title.trim(), local.location.trim() ? `Location: ${local.location.trim()}` : '', local.description.trim()].filter(Boolean);
  const description = clip(parts.join('\n\n') || 'Untitled draft', 2000);
  const body = {
    category: 'other',
    occurredAt: toIso(local.occurredAt) ?? toIso(local.createdAt) ?? new Date().toISOString(),
    description,
    notes: clip(local.notes ?? '', 2000),
  };
  if (mapping) {
    const res = await apiPatch(`/api/incidents/${encodeURIComponent(mapping.serverId)}`, body);
    if (!res.ok) {
      if (res.error.kind === 'not_found') await dropMapping('incident', rec.entityId);
      return failed(res)!;
    }
    return { kind: 'synced' };
  }
  const res = await apiPost<{ incident?: { id?: string } }>('/api/incidents', body);
  if (!res.ok) return failed(res)!;
  const serverId = res.data?.incident?.id;
  if (typeof serverId !== 'string') return { kind: 'error', message: 'invalid_server_response' };
  await saveMapping('incident', rec.entityId, serverId);
  return { kind: 'synced' };
}

async function sendConsent(rec: SyncQueueRecord): Promise<Outcome> {
  const p = rec.payload;
  if (!p || typeof p.purpose !== 'string' || typeof p.state !== 'string' || typeof p.policyVersion !== 'string') {
    return { kind: 'error', message: 'invalid_local_data (consent)' };
  }
  const res = await apiPut('/api/users/consents', { purpose: p.purpose, state: p.state, policyVersion: p.policyVersion });
  return res.ok ? { kind: 'synced' } : failed(res)!;
}

async function sendRecord(rec: SyncQueueRecord): Promise<Outcome> {
  switch (rec.entityType) {
    case 'contact':
      return sendContact(rec);
    case 'sos':
      return sendSos(rec);
    case 'journey':
      return sendJourney(rec);
    case 'incident':
      return sendIncident(rec);
    case 'consent':
      return sendConsent(rec);
    default:
      return { kind: 'error', message: 'unsupported_entity' };
  }
}

// --- processing -----------------------------------------------------------------------------
async function updateRecord(id: string, change: (r: SyncQueueRecord) => SyncQueueRecord): Promise<void> {
  // Re-read so a record deleted by the user mid-request is not resurrected.
  const current = await getRecord('syncQueue', id);
  if (!current) return;
  await putRecord('syncQueue', change(current));
}

function backoffMs(attempts: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds !== undefined) return Math.min(Math.max(retryAfterSeconds * 1000, 1000), BACKOFF_MAX_MS);
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_MAX_MS);
}

type Gate = 'active' | 'offline' | 'unreachable' | 'local-only-backend' | 'signed-out';

/** Is it allowed to send anything? Backend must have a database and the user must be signed in. */
async function checkGate(): Promise<Gate> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  const health = await fetchHealth();
  if (!health) return 'unreachable';
  if (health.services.database !== 'configured') return 'local-only-backend';
  const me = await apiGet('/api/auth/me');
  if (me.ok) return 'active';
  switch (me.error.kind) {
    case 'unauthenticated':
      return 'signed-out';
    case 'backend_not_configured':
      return 'local-only-backend';
    default:
      return 'unreachable';
  }
}

export interface ProcessOptions {
  /** Ignore backoff timers (user pressed "Sync now" or "Retry"). */
  force?: boolean;
}

let running: Promise<SyncSummary> | null = null;

/**
 * Optional hold: records for which it resolves `true` are skipped (stay `pending`, nothing is sent).
 * Used by the first-sign-in import flow so data that existed before sign-in is not uploaded without confirmation.
 */
type SendHold = (record: SyncQueueRecord) => Promise<boolean>;
let sendHold: SendHold | null = null;
export function setSendHold(hold: SendHold | null): void {
  sendHold = hold;
}

/**
 * Send pending records. Sends nothing unless the user is signed in and the backend database is configured.
 * Safe to call repeatedly; concurrent calls share one run.
 */
let rerunRequested: ProcessOptions | null = null;
export function processQueue(options: ProcessOptions = {}): Promise<SyncSummary> {
  if (running) {
    // A record may have been queued after the running pass listed its work: run once more afterwards
    // instead of waiting for the next timer tick.
    rerunRequested = { force: Boolean(rerunRequested?.force || options.force) };
    return running;
  }
  running = (async () => {
    let opts: ProcessOptions | null = options;
    let summary!: SyncSummary;
    while (opts) {
      rerunRequested = null;
      summary = await doProcess(opts);
      opts = rerunRequested;
    }
    return summary;
  })().finally(() => {
    running = null;
    rerunRequested = null;
    notifyChange();
  });
  return running;
}

async function doProcess(options: ProcessOptions): Promise<SyncSummary> {
  const pendingNow = (await listQueue()).some((r) => r.status === 'pending');
  if (!pendingNow && !options.force) return getSyncSummary();

  const gate = await checkGate();
  if (gate !== 'active') {
    setMode(gate);
    return getSyncSummary();
  }
  setMode('active');

  const now = Date.now();
  const due = (await listQueue()).filter(
    (r) => r.status === 'pending' && (options.force || !r.nextAttemptAt || Date.parse(r.nextAttemptAt) <= now),
  );
  const todo: SyncQueueRecord[] = [];
  for (const r of due) {
    if (sendHold && (await sendHold(r).catch(() => true))) continue;
    todo.push(r);
  }

  for (const rec of todo) {
    // The user may have deleted it while earlier records were being sent.
    if (!(await getRecord('syncQueue', rec.id))) continue;
    const outcome = await sendRecord(rec);
    if (outcome.kind === 'synced') {
      await updateRecord(rec.id, (r) => {
        const next: SyncQueueRecord = { ...r, status: 'synced' };
        delete next.lastError;
        delete next.attempts;
        delete next.nextAttemptAt;
        return next;
      });
    } else if (outcome.kind === 'drop') {
      await deleteRecord('syncQueue', rec.id);
    } else if (outcome.kind === 'error') {
      await updateRecord(rec.id, (r) => {
        const next: SyncQueueRecord = { ...r, status: 'error', lastError: outcome.message };
        delete next.nextAttemptAt;
        return next;
      });
    } else if (outcome.kind === 'transient') {
      await updateRecord(rec.id, (r) => {
        const attempts = (r.attempts ?? 0) + 1;
        return {
          ...r,
          status: 'pending',
          attempts,
          lastError: outcome.code,
          nextAttemptAt: new Date(Date.now() + backoffMs(attempts, outcome.retryAfterSeconds)).toISOString(),
        };
      });
      setMode('unreachable');
      break; // server or network trouble: stop and try again later
    } else if (outcome.kind === 'unauthenticated') {
      setMode('paused-sign-in');
      break;
    } else {
      setMode('local-only-backend');
      break;
    }
    notifyChange();
  }
  return getSyncSummary();
}

let scheduled: ReturnType<typeof setTimeout> | null = null;

/** Run once now, whenever connectivity returns, and on a timer while records are waiting. Returns an unsubscribe function. */
export function startSyncService(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const run = () => void processQueue().catch(() => undefined);
  const tick = () => {
    run();
    scheduled = setTimeout(tick, 60_000);
  };
  window.addEventListener('online', run);
  scheduled = setTimeout(tick, 0);
  return () => {
    window.removeEventListener('online', run);
    if (scheduled) clearTimeout(scheduled);
    scheduled = null;
  };
}

/** Test helper: forget the cached mode so tests start from "not checked yet". */
export function resetSyncStateForTests(): void {
  mode = 'unknown';
  available = false;
  running = null;
  rerunRequested = null;
  sendHold = null;
}
