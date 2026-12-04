import { openDB, type IDBPDatabase } from 'idb';

/**
 * Outbox for SOS alerts that could not reach the server yet. It lives in its own small IndexedDB database
 * so the service worker (public/push-sw.js) can read and send it with Background Sync when the app is closed.
 * The two sides share the layout below; keep them in step.
 *
 * An entry exists from the moment the user pressed SOS until the server has accepted the alert. It is the
 * single source of truth for delivery: nothing is reported as sent while an entry is not `done`.
 */
export const OUTBOX_DB = 'sheguard-sos-outbox';
export const OUTBOX_STORE = 'alerts';
export const OUTBOX_SYNC_TAG = 'sheguard-sos-outbox';

export interface OutboxEntry {
  /** Local SOS record id. */
  id: string;
  /** When the user pressed SOS (ISO). The guardian push shows this time, not the time it was finally sent. */
  occurredAt: string;
  location: { lat: number; lng: number; accuracy: number } | null;
  battery: number | null;
  message: string;
  /** Server ids of the selected contacts known when the alert was queued. */
  contactIds: string[];
  /** Set once the server created the event; makes a retry skip creation (exactly-once). */
  eventId?: string;
  /** Server accepted the alert (created and notified, or nothing could be notified). */
  done?: boolean;
  /** Result of the server notify call, kept for the app to show after a worker send. */
  guardiansSent?: number;
  guardiansFailed?: number;
  /** The user pressed "I'm safe" before the alert was delivered. */
  safe?: boolean;
  /** The "I'm safe" cancellation reached the server (it then sends the follow-up). */
  cancelSent?: boolean;
  /** Permanent rejection by the server (4xx); the entry is no longer retried. */
  failed?: string;
  updatedAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(OUTBOX_DB, 1, {
    upgrade(d) {
      if (!d.objectStoreNames.contains(OUTBOX_STORE)) d.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
    },
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export async function putOutbox(entry: OutboxEntry): Promise<void> {
  await (await db()).put(OUTBOX_STORE, { ...entry, updatedAt: new Date().toISOString() });
}
export async function getOutbox(id: string): Promise<OutboxEntry | undefined> {
  return (await db()).get(OUTBOX_STORE, id) as Promise<OutboxEntry | undefined>;
}
export async function listOutbox(): Promise<OutboxEntry[]> {
  const all = (await (await db()).getAll(OUTBOX_STORE)) as OutboxEntry[];
  return all.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
}
export async function deleteOutbox(id: string): Promise<void> {
  await (await db()).delete(OUTBOX_STORE, id);
}
export async function clearOutbox(): Promise<void> {
  await (await db()).clear(OUTBOX_STORE);
}
/** Test helper. */
export async function closeOutbox(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}

/** Updates the last known location of a queued alert so it is sent with the freshest position. */
export async function updateOutboxLocation(id: string, location: OutboxEntry['location']): Promise<void> {
  const cur = await getOutbox(id);
  if (!cur || cur.eventId || !location) return;
  await putOutbox({ ...cur, location });
}

/** Asks the browser to wake the service worker when a connection is back (Chrome/Android). Never throws. */
export async function registerBackgroundSync(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<undefined>((r) => setTimeout(() => r(undefined), 1500)),
    ]);
    const sync = (reg as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined)?.sync;
    if (!sync) return false;
    await sync.register(OUTBOX_SYNC_TAG);
    return true;
  } catch {
    return false;
  }
}
