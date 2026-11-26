import { deleteRecord, getAllRecords, getRecord, putRecord } from '../store/db';
import type { SyncQueueRecord } from '../types';

/**
 * Sync_Queue (Req 13.5-13.9). Every local write inserts a `pending` record.
 * A record becomes `synced` only when the configured sync endpoint explicitly
 * acknowledges that record's id; it becomes `error` on any failure and is
 * retained for retry. Records leave the queue only by explicit user deletion.
 * "synced" means the backend acknowledged the record; it never means a
 * message, call or share reached a person.
 */

export type SyncEntityType = SyncQueueRecord['entityType'];
export type SyncOperation = SyncQueueRecord['operation'];

/** Presentation state: "local only" when no endpoint is configured (Req 13.8). */
export type SyncDisplayStatus = 'local-only' | 'pending' | 'error' | 'synced';

const REQUEST_TIMEOUT_MS = 10000;

/** The configured sync endpoint, or null when VITE_SYNC_ENDPOINT is empty/unset. */
export function getSyncEndpoint(): string | null {
  const raw = (import.meta.env?.VITE_SYNC_ENDPOINT as string | undefined)?.trim();
  return raw ? raw : null;
}

export function isSyncConfigured(): boolean {
  return getSyncEndpoint() !== null;
}

/** Display state of a record: never "synced" unless the stored status is `synced`. */
export function displayStatus(record: SyncQueueRecord, endpoint: string | null = getSyncEndpoint()): SyncDisplayStatus {
  if (record.status === 'synced') return 'synced';
  if (record.status === 'error') return 'error';
  return endpoint ? 'pending' : 'local-only';
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `q_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** Insert a `pending` record for a local write. Never throws into the caller's write path. */
export async function enqueue(
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncOperation,
): Promise<SyncQueueRecord | null> {
  const record: SyncQueueRecord = {
    id: newId(),
    entityType,
    entityId,
    operation,
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  try {
    await putRecord('syncQueue', record);
    notifyChange();
    return record;
  } catch {
    return null;
  }
}

/** All queue records, oldest first. */
export async function listQueue(): Promise<SyncQueueRecord[]> {
  const all = await getAllRecords('syncQueue');
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Remove a record from the queue (explicit user action or Safety_History deletion, Req 13.9). */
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

export interface SyncSummary {
  configured: boolean;
  pending: number;
  error: number;
  synced: number;
  total: number;
}

export async function getSyncSummary(): Promise<SyncSummary> {
  const all = await listQueue();
  const count = (s: SyncQueueRecord['status']) => all.filter((r) => r.status === s).length;
  return {
    configured: isSyncConfigured(),
    pending: count('pending'),
    error: count('error'),
    synced: count('synced'),
    total: all.length,
  };
}

// --- change notification for UI -------------------------------------------
const listeners = new Set<() => void>();
export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function notifyChange(): void {
  listeners.forEach((l) => l());
}

// --- processing -------------------------------------------------------------
interface Ack {
  id?: unknown;
  status?: unknown;
  error?: unknown;
}

async function setStatus(record: SyncQueueRecord, status: 'synced' | 'error', error?: string): Promise<void> {
  // Re-read so a record deleted by the user mid-request is not resurrected.
  const current = await getRecord('syncQueue', record.id);
  if (!current) return;
  const next: SyncQueueRecord = { ...current, status };
  if (status === 'error') next.lastError = error ?? 'sync_failed';
  else delete next.lastError;
  await putRecord('syncQueue', next);
}

let running: Promise<SyncSummary> | null = null;

/**
 * Send pending/error records to the endpoint (if configured). Without an
 * endpoint nothing changes and records stay "local only". Safe to call
 * repeatedly; concurrent calls share one run.
 */
export function processQueue(endpointOverride?: string | null): Promise<SyncSummary> {
  if (running) return running;
  running = doProcess(endpointOverride === undefined ? getSyncEndpoint() : endpointOverride).finally(() => {
    running = null;
    notifyChange();
  });
  return running;
}

async function doProcess(endpoint: string | null): Promise<SyncSummary> {
  if (!endpoint || (typeof navigator !== 'undefined' && navigator.onLine === false)) return getSyncSummary();
  const todo = (await listQueue()).filter((r) => r.status !== 'synced');
  if (todo.length === 0) return getSyncSummary();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    // Only queue metadata is sent, never record contents (location, messages, phone numbers).
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        records: todo.map(({ id, entityType, entityId, operation, createdAt }) => ({
          id,
          entityType,
          entityId,
          operation,
          createdAt,
        })),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      for (const r of todo) await setStatus(r, 'error', `http_${res.status}`);
      return getSyncSummary();
    }
    const body = (await res.json().catch(() => null)) as { results?: Ack[] } | null;
    const results = Array.isArray(body?.results) ? body!.results! : [];
    const byId = new Map<string, Ack>();
    for (const a of results) if (a && typeof a.id === 'string') byId.set(a.id, a);
    for (const r of todo) {
      const ack = byId.get(r.id);
      if (ack && ack.status === 'synced') await setStatus(r, 'synced');
      else await setStatus(r, 'error', typeof ack?.error === 'string' ? ack.error : 'not_acknowledged');
    }
  } catch (err) {
    const message = err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network_error';
    for (const r of todo) await setStatus(r, 'error', message);
  } finally {
    clearTimeout(timer);
  }
  return getSyncSummary();
}

/** Run once now and again whenever connectivity returns. Returns an unsubscribe function. */
export function startSyncService(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const run = () => void processQueue().catch(() => undefined);
  window.addEventListener('online', run);
  run();
  return () => window.removeEventListener('online', run);
}
