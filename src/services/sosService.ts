import { getRecord, putRecord } from '../store/db';
import { trackEvent } from './analyticsService';
import { getSettings } from '../store/localStorage';
import type { SosLocation, SosRecord } from '../types';
import { enqueue, getServerId, processQueue } from './syncService';
import { apiPost, describeApiError } from './apiClient';
import { requestLocation, type LocationResult } from './locationService';
import { listContacts } from './contactsService';

export const MIN_COUNTDOWN_SECONDS = 3;
export const MAX_COUNTDOWN_SECONDS = 30;
export const DEFAULT_COUNTDOWN_SECONDS = 5;
export const LOCATION_UNAVAILABLE_TEXT = 'location unavailable';

/** SOS state machine: idle → confirming → counting → locating → ready → prepared. */
export type SosState = 'idle' | 'confirming' | 'counting' | 'locating' | 'ready' | 'prepared';

type LocationInput = LocationResult | SosLocation | null | undefined;

function toSosLocation(location: LocationInput): SosLocation | null {
  if (!location) return null;
  if ('status' in location) {
    if (location.status !== 'ok') return null;
    return { lat: location.lat, lng: location.lng, accuracy: location.accuracy, mapLink: location.mapLink };
  }
  return location;
}

/**
 * Compose the Prepared_Message using the exact template from Req 6.8.
 * [location] is "lat, lng Map_Link" when known, otherwise "location unavailable".
 */
export function composeSosMessage(location: LocationInput): string {
  const loc = toSosLocation(location);
  const where = loc ? `${loc.lat}, ${loc.lng} ${loc.mapLink}` : LOCATION_UNAVAILABLE_TEXT;
  return `EMERGENCY ALERT: I may need assistance. My current location is: ${where}. Please contact me or seek appropriate help.`;
}

/** Clamp a countdown to 3-30s; non-finite values yield the 5s default. */
export function clampCountdownSeconds(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_COUNTDOWN_SECONDS;
  return Math.min(MAX_COUNTDOWN_SECONDS, Math.max(MIN_COUNTDOWN_SECONDS, Math.round(value)));
}

/** Countdown duration from Settings (3-30s, default 5s). */
export function getCountdownSeconds(): number {
  return clampCountdownSeconds(getSettings().sosCountdownSeconds);
}

export function isTestMode(): boolean {
  return getSettings().testModeEnabled === true;
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `s_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** The message and defaults produced once the flow reaches "ready". */
export interface SosReady {
  message: string;
  location: SosLocation | null;
  isTest: boolean;
  /** Contacts marked as share-selected; the default recipients (Req 6.9). */
  defaultRecipientIds: string[];
}

export type SosOutcome = { cancelled: true } | { cancelled: false; ready: SosReady };

export interface RunSosOptions {
  /** Defaults to Settings. */
  countdownSeconds?: number;
  /** Defaults to Settings. */
  testMode?: boolean;
  onStateChange?: (state: SosState) => void;
  /** Called with the remaining seconds, starting at the full duration. */
  onTick?: (remainingSeconds: number) => void;
  /** Defaults to the Location_Service. */
  getLocation?: () => Promise<LocationResult>;
}

export interface SosFlowHandle {
  /** Cancelling during the countdown stops it and prepares nothing (Req 6.4). */
  cancel: () => void;
  done: Promise<SosOutcome>;
}

/**
 * Run the flow from the confirmed activation (the UI owns idle/confirming):
 * counting → locating → ready. Nothing is persisted or opened here; call
 * `finalizeSos` to record the activation. Location denial or failure continues
 * without coordinates (Req 6.6).
 */
export function runSosFlow(options: RunSosOptions = {}): SosFlowHandle {
  const seconds = clampCountdownSeconds(options.countdownSeconds ?? getCountdownSeconds());
  const testMode = options.testMode ?? isTestMode();
  const emit = (s: SosState): void => options.onStateChange?.(s);
  const getLocation = options.getLocation ?? requestLocation;

  let timer: ReturnType<typeof setInterval> | undefined;
  let cancelled = false;
  let resolveCancel: (() => void) | undefined;

  const cancelled$ = new Promise<'cancelled'>((resolve) => {
    resolveCancel = () => resolve('cancelled');
  });

  const countdown = new Promise<'elapsed'>((resolve) => {
    let remaining = seconds;
    emit('counting');
    options.onTick?.(remaining);
    timer = setInterval(() => {
      remaining -= 1;
      options.onTick?.(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        resolve('elapsed');
      }
    }, 1000);
  });

  const cancel = (): void => {
    if (cancelled) return;
    cancelled = true;
    if (timer) clearInterval(timer);
    emit('idle');
    resolveCancel?.();
  };

  const done = (async (): Promise<SosOutcome> => {
    const first = await Promise.race([countdown, cancelled$]);
    if (first === 'cancelled' || cancelled) return { cancelled: true };

    emit('locating');
    let location: SosLocation | null = null;
    try {
      location = toSosLocation(await getLocation());
    } catch {
      location = null;
    }

    const contacts = await listContacts().catch(() => []);
    const ready: SosReady = {
      message: composeSosMessage(location),
      location,
      isTest: testMode,
      defaultRecipientIds: contacts.filter((c) => c.shareSelected).map((c) => c.id),
    };
    emit('ready');
    return { cancelled: false, ready };
  })();

  return { cancel, done };
}

/**
 * Persist the activation with a timestamp and status "prepared" (or "test" in
 * Test_Mode) and move to the "prepared" state (Req 6.10, 6.13). This only
 * stores a record; it opens no SMS, share or dial action and never implies
 * delivery.
 */
export async function finalizeSos(ready: SosReady, recipientContactIds: string[]): Promise<SosRecord> {
  const record: SosRecord = {
    id: newId(),
    createdAt: new Date().toISOString(),
    status: ready.isTest ? 'test' : 'prepared',
    location: ready.location,
    recipientContactIds: ready.isTest ? [] : recipientContactIds,
    message: ready.message,
  };
  await putRecord('sosRecords', record);
  await enqueue('sos', record.id, 'create');
  if (ready.isTest) trackEvent('sos_test_run');
  return record;
}

/**
 * Update the stored record's recipients to the contacts the user actually
 * chose when preparing the SMS. Test records keep an empty list (Req 6.13).
 * Returns null when the record no longer exists.
 */
export async function updateSosRecipients(recordId: string, recipientContactIds: string[]): Promise<SosRecord | null> {
  const existing = await getRecord('sosRecords', recordId);
  if (!existing) return null;
  if (existing.status === 'test') return existing;
  const updated: SosRecord = { ...existing, recipientContactIds: [...recipientContactIds] };
  await putRecord('sosRecords', updated);
  await enqueue('sos', recordId, 'update');
  return updated;
}

/** Outcome of asking the server to hand the prepared message to the SMS provider. */
export type ProviderSendOutcome =
  | { ok: true; sent: number; failed: number; skipped: number }
  | { ok: false; code: string };
/**
 * Hand the event's message to the SHEGUARD SMS provider for its verified, consented contacts. A success
 * means the provider accepted the message, not that anyone received it (Delivery_Status stays honest).
 */
export async function sendSosViaProvider(recordId: string): Promise<ProviderSendOutcome> {
  await processQueue({ force: true }).catch(() => undefined);
  const mapping = await getServerId('sos', recordId);
  if (!mapping) return { ok: false, code: 'not_synced' };
  const res = await apiPost<{
    results?: { status: string }[];
    skipped?: unknown[];
  }>(`/api/sos/${encodeURIComponent(mapping.serverId)}/notify`);
  if (!res.ok) {
    return { ok: false, code: describeApiError(res.error) };
  }
  const results = res.data.results ?? [];
  return {
    ok: true,
    sent: results.filter((r) => r.status === 'sent_to_provider').length,
    failed: results.filter((r) => r.status === 'failed').length,
    skipped: res.data.skipped?.length ?? 0,
  };
}
