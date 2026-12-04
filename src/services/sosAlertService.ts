import { getRecord, putRecord } from '../store/db';
import { getSettings } from '../store/localStorage';
import type { SosLocation, SosRecord, TrustedContact } from '../types';
import { apiPatch, apiPost } from './apiClient';
import { listContacts } from './contactsService';
import { listGuardians } from './guardianService';
import { accountName, wasSignedIn } from './profileService';
import { buildSmsLink, isSmsCapableDevice, openSms } from './smsService';
import { finalizeSos, type SosReady } from './sosService';
import { startLiveTracking } from './sosLocation';
import {
  deleteOutbox,
  getOutbox,
  listOutbox,
  putOutbox,
  registerBackgroundSync,
  type OutboxEntry,
} from './sosOutbox';
import { getServerId, recordServerId } from './syncService';
import { getBatteryPercent } from './deviceService';

export const OUTBOX_EVENT = 'sheguard:sos-outbox';

/** Runs `fn` while holding a lock shared with the service worker, so one alert is never sent twice. */
async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (typeof navigator !== 'undefined' ? navigator : undefined)?.locks;
  if (locks?.request) return (await locks.request('sheguard-sos-outbox', fn)) as T;
  return fn();
}

export type DeliverStatus = 'sent' | 'pending' | 'failed' | 'skipped';
export interface DeliverResult {
  status: DeliverStatus;
  entry?: OutboxEntry;
}

function isTransient(res: { error: { kind: string; status: number } }): boolean {
  const k = res.error.kind;
  return k === 'network' || k === 'server' || k === 'rate_limited' || k === 'unauthenticated' || k === 'csrf_failed';
}

async function markRecord(id: string, alert: SosRecord['alert']): Promise<void> {
  const rec = await getRecord('sosRecords', id);
  if (rec && rec.status !== 'test') await putRecord('sosRecords', { ...rec, alert });
}

/**
 * Sends one queued alert: creates the event (once; the server id is saved before notifying) and asks the
 * server to notify the guardians. Safe to call repeatedly and from several tabs: it never sends twice.
 */
export function deliverOutboxEntry(id: string): Promise<DeliverResult> {
  return withLock(async (): Promise<DeliverResult> => {
    let entry = await getOutbox(id);
    if (!entry || entry.done || entry.failed) return { status: 'skipped', ...(entry ? { entry } : {}) };
    if (entry.safe && !entry.eventId) {
      // Cancelled before the server ever heard of it: nothing to send, nothing to follow up.
      await deleteOutbox(id);
      return { status: 'skipped' };
    }
    if (!entry.eventId) {
      const res = await apiPost<{ event?: { id?: string } }>('/api/sos', {
        mode: 'real',
        locationConsent: entry.location !== null,
        ...(entry.location ? { lat: entry.location.lat, lng: entry.location.lng, accuracy: entry.location.accuracy } : {}),
        ...(entry.battery !== null ? { battery: entry.battery } : {}),
        message: entry.message.slice(0, 2000),
        contactIds: entry.contactIds,
        occurredAt: entry.occurredAt,
      });
      if (!res.ok) {
        if (isTransient(res)) return { status: 'pending', entry };
        entry = { ...entry, failed: res.error.code };
        await putOutbox(entry);
        return { status: 'failed', entry };
      }
      const eventId = res.data?.event?.id;
      if (typeof eventId !== 'string') return { status: 'pending', entry };
      entry = { ...entry, eventId };
      await putOutbox(entry);
      await recordServerId('sos', id, eventId).catch(() => undefined);
    }
    const res = await apiPost<{ results?: { status: string }[]; guardianResults?: { status: string }[] }>(
      `/api/sos/${encodeURIComponent(entry.eventId!)}/notify`,
    );
    if (!res.ok) {
      const code = res.error.code;
      // Nothing configured or nobody eligible: the server has the alert; there is just no one to push to.
      if (code === 'notification_not_configured' || code === 'no_eligible_contacts') {
        entry = { ...entry, done: true, guardiansSent: 0, guardiansFailed: 0 };
      } else if (isTransient(res)) return { status: 'pending', entry };
      else {
        entry = { ...entry, failed: code };
        await putOutbox(entry);
        return { status: 'failed', entry };
      }
    } else {
      const g = res.data.guardianResults ?? [];
      entry = {
        ...entry,
        done: true,
        guardiansSent: g.filter((x) => x.status === 'sent_to_provider').length,
        guardiansFailed: g.filter((x) => x.status !== 'sent_to_provider').length,
      };
    }
    await putOutbox(entry);
    await markRecord(id, entry.safe ? 'safe' : 'sent');
    return { status: 'sent', entry };
  });
}

async function sendPendingCancel(entry: OutboxEntry): Promise<void> {
  if (!entry.safe || !entry.eventId || entry.cancelSent) return;
  const res = await apiPatch(`/api/sos/${encodeURIComponent(entry.eventId)}`, { status: 'cancelled' });
  if (res.ok || res.error.kind === 'not_found' || res.error.kind === 'conflict') await putOutbox({ ...entry, cancelSent: true });
}

let flushing: Promise<DeliverResult[]> | null = null;
/**
 * Sends every queued alert and pending "I'm safe" follow-up. Called when the app opens, when the connection
 * comes back and (via the service worker) from Background Sync. Reports back through OUTBOX_EVENT.
 */
export function flushOutbox(): Promise<DeliverResult[]> {
  if (flushing) return flushing;
  flushing = (async () => {
    const out: DeliverResult[] = [];
    try {
      for (const e of await listOutbox()) {
        if (e.failed) continue;
        if (!e.done || (e.safe && !e.cancelSent)) {
          const r = e.done ? { status: 'skipped' as const } : await deliverOutboxEntry(e.id);
          out.push(r);
          const cur = await getOutbox(e.id);
          if (cur) await sendPendingCancel(cur);
        }
      }
    } catch {
      // The next trigger retries.
    } finally {
      flushing = null;
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail: { sent: out.filter((r) => r.status === 'sent').length } }));
    }
    return out;
  })();
  return flushing;
}

/** Number of saved alerts that still wait for a connection. */
export async function pendingOutboxCount(): Promise<number> {
  return (await listOutbox().catch(() => [])).filter((e) => !e.done && !e.failed && !e.safe).length;
}

let started = false;
/** Wires the automatic retry triggers. Call once at app start. */
export function startOutboxSync(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const run = () => void flushOutbox();
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run();
  });
  navigator.serviceWorker?.addEventListener?.('message', (ev: MessageEvent) => {
    if ((ev.data as { type?: string } | null)?.type === 'sheguard-sos-outbox-done') window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail: { sent: 1 } }));
  });
  setTimeout(run, 1500);
}

export type SosDelivery =
  /** The server accepted the alert (guardians were pushed). */
  | 'sent'
  /** No connection or the server did not answer: saved on this device, sent automatically later. */
  | 'queued'
  /** Test Mode: nothing sent. */
  | 'test'
  /** Not signed in: only the SMS fallback exists. */
  | 'local';

export interface SosDispatch {
  record: SosRecord;
  delivery: SosDelivery;
  guardiansSent: number;
  guardiansFailed: number;
  /** Local ids of the contacts whose phone should get a prefilled SMS now. */
  smsContactIds: string[];
  /** Server event id when the server already knows the alert. */
  eventId: string | null;
}

/** Contacts with no accepted guardian link (Web Push cannot reach them), by local id. */
export async function contactsWithoutGuardian(ids: string[]): Promise<string[]> {
  const guardians = await listGuardians();
  if (!guardians) return ids;
  const covered = new Set(guardians.filter((g) => g.accepted && !g.expired && g.contactId).map((g) => g.contactId as string));
  const out: string[] = [];
  for (const id of ids) {
    const server = await getServerId('contact', id);
    if (!server || !covered.has(server.serverId)) out.push(id);
  }
  return out;
}

export interface DispatchOptions {
  signedIn: boolean;
  /** True when the SMS provider (Twilio) is configured: it covers verified contacts, so no prefill for them. */
  smsProviderConfigured?: boolean;
  online?: boolean;
}

/**
 * Hands a finished SOS to the right channel for the connection it has. Test Mode only stores a test record.
 * A real alert is saved in the outbox first, so it survives a closed tab and is sent exactly once.
 */
export async function dispatchSos(ready: SosReady, recipientIds: string[], options: DispatchOptions): Promise<SosDispatch> {
  if (ready.isTest) {
    const record = await finalizeSos(ready, []);
    return { record, delivery: 'test', guardiansSent: 0, guardiansFailed: 0, smsContactIds: [], eventId: null };
  }
  const online = options.online ?? (typeof navigator === 'undefined' || navigator.onLine !== false);
  const signedIn = options.signedIn || wasSignedIn();
  if (!signedIn) {
    const record = await finalizeSos(ready, recipientIds);
    return { record, delivery: 'local', guardiansSent: 0, guardiansFailed: 0, smsContactIds: recipientIds, eventId: null };
  }
  const occurredAt = new Date().toISOString();
  const record = await finalizeSos(ready, recipientIds, { alert: 'queued', sync: false });
  const contactIds: string[] = [];
  for (const id of recipientIds) {
    const m = await getServerId('contact', id);
    if (m) contactIds.push(m.serverId);
  }
  await putOutbox({
    id: record.id,
    occurredAt,
    location: ready.location ? { lat: ready.location.lat, lng: ready.location.lng, accuracy: ready.location.accuracy } : null,
    battery: ready.battery,
    message: ready.message,
    contactIds,
    updatedAt: occurredAt,
  });
  void registerBackgroundSync();
  if (!online) {
    return { record, delivery: 'queued', guardiansSent: 0, guardiansFailed: 0, smsContactIds: recipientIds, eventId: null };
  }
  const res = await deliverOutboxEntry(record.id);
  if (res.status === 'sent' && res.entry) {
    const uncovered = await contactsWithoutGuardian(recipientIds);
    return {
      record: { ...record, alert: 'sent' },
      delivery: 'sent',
      guardiansSent: res.entry.guardiansSent ?? 0,
      guardiansFailed: res.entry.guardiansFailed ?? 0,
      smsContactIds: options.smsProviderConfigured ? [] : uncovered,
      eventId: res.entry.eventId ?? null,
    };
  }
  return { record, delivery: 'queued', guardiansSent: 0, guardiansFailed: 0, smsContactIds: recipientIds, eventId: res.entry?.eventId ?? null };
}

/** Opens the phone's SMS app with `message` addressed to the given contacts (one tap on Send). Mobile only. */
export function openSmsFor(contacts: TrustedContact[], ids: string[], message: string): boolean {
  const chosen = contacts.filter((c) => ids.includes(c.id));
  if (chosen.length === 0 || !isSmsCapableDevice()) return false;
  openSms(buildSmsLink(chosen.map((c) => c.phone), message));
  return true;
}

export function safeMessage(): string {
  const name = accountName() || getSettings().sosName.trim() || 'A SHEGUARD user';
  return `${name} is safe now. The SOS alert was cancelled.`;
}

export interface CancelResult {
  /** The server was told (it sends the follow-up push). */
  serverNotified: boolean;
  /** The alert never reached the server, so nobody was alerted and nobody needs a follow-up. */
  neverSent?: boolean;
}

/**
 * "I'm safe": marks the alert safe. If the server knows the alert it sends the follow-up to everyone who got
 * it; if the alert was never delivered it is simply dropped. When offline the cancellation is kept and
 * sent as soon as a connection returns.
 */
export function cancelAlert(recordId: string): Promise<CancelResult> {
  // Holding the lock waits for a send that is in flight, so the follow-up never races the alert.
  return withLock(async () => {
    await markRecord(recordId, 'safe');
    const entry = await getOutbox(recordId);
    if (!entry) return { serverNotified: false };
    if (!entry.eventId && !entry.done) {
      // The server never heard of it: drop it, nobody was alerted.
      await deleteOutbox(recordId);
      return { serverNotified: false, neverSent: true };
    }
    await putOutbox({ ...entry, safe: true });
    await sendPendingCancel({ ...entry, safe: true });
    return { serverNotified: Boolean((await getOutbox(recordId))?.cancelSent) };
  });
}

/**
 * While the alert is active and the app is open, sends the newest position every 30 s (max 60 min).
 * Only runs when the alert carries a location the user consented to.
 */
let stopLive: (() => void) | null = null;
export function stopLiveLocation(): void {
  stopLive?.();
  stopLive = null;
}
export function startLiveLocation(recordId: string, location: SosLocation | null): void {
  stopLiveLocation();
  if (!location) return;
  stopLive = startLiveTracking({
    send: async (pos) => {
      const eventId = (await getOutbox(recordId))?.eventId ?? (await getServerId('sos', recordId))?.serverId;
      if (!eventId) return true;
      const b = await getBatteryPercent();
      const res = await apiPatch(`/api/sos/${encodeURIComponent(eventId)}/location`, { ...pos, ...(b !== null ? { battery: b } : {}) });
      if (res.ok || res.error.kind === 'rate_limited' || res.error.kind === 'network') return true;
      return false;
    },
  });
}

/** Local contacts as used by the SOS page. */
export async function sosContacts(): Promise<TrustedContact[]> {
  return listContacts().catch(() => []);
}
