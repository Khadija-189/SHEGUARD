import { getRecord, putRecord } from '../store/db';
import { trackEvent } from './analyticsService';
import { getSettings } from '../store/localStorage';
import { getLanguage, type Language } from './i18nService';
import type { SosLocation, SosRecord } from '../types';
import { enqueue, getServerId, processQueue } from './syncService';
import { apiGet, apiPost, describeApiError } from './apiClient';
import { requestLocation, type LocationResult } from './locationService';
import { listContacts } from './contactsService';

export const MIN_COUNTDOWN_SECONDS = 3;
export const MAX_COUNTDOWN_SECONDS = 30;
export const DEFAULT_COUNTDOWN_SECONDS = 5;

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

export interface ComposeOptions {
  /** Sender name for the message; only the first word is used. Defaults to Settings. */
  name?: string;
  /** Defaults to the app language. */
  language?: Language;
  /** Time shown in the message. Defaults to now. */
  now?: Date;
}
const FALLBACK_NAME: Record<Language, string> = {
  en: 'a SHEGUARD user',
  ur: 'ایک شیگارڈ صارف',
  'ur-roman': 'ek SHEGUARD user',
};
function firstName(raw: string | undefined): string {
  return (raw ?? '').trim().split(/\s+/)[0]?.slice(0, 30) ?? '';
}
function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
/**
 * Compose the SOS help message in the user's language: short, urgent, only the Google Maps link the user
 * consented to (no tracking). Without a location it says so and asks the contact to call.
 */
export function composeSosMessage(location: LocationInput, options: ComposeOptions = {}): string {
  const lang: Language = options.language ?? getLanguage();
  const name = firstName(options.name ?? getSettings().sosName) || FALLBACK_NAME[lang];
  const loc = toSosLocation(location);
  const time = hhmm(options.now ?? new Date());
  const acc = loc ? Math.max(1, Math.round(loc.accuracy)) : 0;
  if (lang === 'ur') {
    return loc
      ? `SOS از ${name}: مجھے مدد چاہیے۔ میری لوکیشن: ${loc.mapLink} (درستگی ±${acc}م، ${time})۔ براہ کرم مجھے کال کریں یا ہنگامی سروس سے رابطہ کریں (پولیس 15، ریسکیو 1122)۔`
      : `SOS از ${name}: مجھے مدد چاہیے۔ لوکیشن دستیاب نہیں – براہ کرم مجھے کال کریں۔ (پولیس 15، ریسکیو 1122)`;
  }
  if (lang === 'ur-roman') {
    return loc
      ? `SOS ${name} ki taraf se: Mujhe madad chahiye. Meri location: ${loc.mapLink} (accuracy ±${acc}m, ${time}). Meherbani karke mujhe call karein ya emergency services se rabta karein (Police 15, Rescue 1122).`
      : `SOS ${name} ki taraf se: Mujhe madad chahiye. Location dastiyab nahi – meherbani karke mujhe call karein. (Police 15, Rescue 1122)`;
  }
  return loc
    ? `SOS from ${name}: I need help. My location: ${loc.mapLink} (accuracy ±${acc}m, ${time}). Please call me or contact local emergency services (Police 15, Rescue 1122).`
    : `SOS from ${name}: I need help. Location unavailable – please call me. If you cannot reach me, contact local emergency services (Police 15, Rescue 1122).`;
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

/** Per-contact state shown to the user. `sent_to_provider` is NOT delivery; only `delivered` is confirmed. */
export type ContactSendStatus =
  | 'sent_to_provider'
  | 'delivered'
  | 'failed'
  | 'skipped_unverified'
  | 'skipped_no_consent'
  | 'skipped_other';
export interface ContactSendResult {
  /** Local contact id. */
  contactId: string;
  status: ContactSendStatus;
}
/** One Web Push alert to a guardian's device. `sent_to_provider` means the push service accepted it; there is no read receipt. */
export interface GuardianSendResult {
  label: string;
  status: 'sent_to_provider' | 'failed';
}
/** Outcome of asking the server to hand the prepared message to the SMS provider. */
export type ProviderSendOutcome =
  | { ok: true; sent: number; failed: number; skipped: number; contacts: ContactSendResult[]; guardians?: GuardianSendResult[] }
  | { ok: false; code: string };
function skipStatus(reason: string): ContactSendStatus {
  if (reason === 'unverified') return 'skipped_unverified';
  if (reason === 'no_consent') return 'skipped_no_consent';
  return 'skipped_other';
}
/** Map server contact ids back to the local ids of this event's recipients. */
async function serverToLocalContactIds(localIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const id of localIds) {
    const m = await getServerId('contact', id);
    if (m) map.set(m.serverId, id);
  }
  return map;
}
async function recipientsOf(recordId: string): Promise<string[]> {
  return (await getRecord('sosRecords', recordId))?.recipientContactIds ?? [];
}
/**
 * Hand the event's message to the SHEGUARD SMS provider for its verified, consented contacts. A success
 * means the provider accepted the message, not that anyone received it (Delivery_Status stays honest).
 */
export async function sendSosViaProvider(recordId: string): Promise<ProviderSendOutcome> {
  await processQueue({ force: true }).catch(() => undefined);
  const mapping = await getServerId('sos', recordId);
  if (!mapping) return { ok: false, code: 'not_synced' };
  const localIds = await recipientsOf(recordId);
  const res = await apiPost<{
    results?: { contactId: string; status: string }[];
    skipped?: { contactId: string; reason: string }[];
    guardianResults?: { label: string; status: string }[];
  }>(`/api/sos/${encodeURIComponent(mapping.serverId)}/notify`);
  if (!res.ok) {
    if (res.error.code === 'no_eligible_contacts') {
      return {
        ok: true,
        sent: 0,
        failed: 0,
        skipped: localIds.length,
        contacts: localIds.map((contactId) => ({ contactId, status: 'skipped_unverified' as const })),
      };
    }
    return { ok: false, code: describeApiError(res.error) };
  }
  const toLocal = await serverToLocalContactIds(localIds);
  const results = res.data.results ?? [];
  const skipped = res.data.skipped ?? [];
  const contacts: ContactSendResult[] = [];
  for (const r of results) {
    contacts.push({ contactId: toLocal.get(r.contactId) ?? r.contactId, status: r.status === 'sent_to_provider' ? 'sent_to_provider' : 'failed' });
  }
  for (const k of skipped) {
    contacts.push({ contactId: toLocal.get(k.contactId) ?? k.contactId, status: k.reason === 'already_sent' ? 'sent_to_provider' : skipStatus(k.reason) });
  }
  return {
    ok: true,
    sent: results.filter((r) => r.status === 'sent_to_provider').length,
    failed: results.filter((r) => r.status === 'failed').length,
    skipped: skipped.length,
    contacts,
    guardians: (res.data.guardianResults ?? []).map((g) => ({
      label: g.label,
      status: g.status === 'sent_to_provider' ? ('sent_to_provider' as const) : ('failed' as const),
    })),
  };
}
/** Fetch provider-confirmed deliveries ("delivered") for an event, keyed by local contact id. */
export async function fetchDeliveredContacts(recordId: string): Promise<string[]> {
  const mapping = await getServerId('sos', recordId);
  if (!mapping) return [];
  const res = await apiGet<{ event?: { deliveries?: { contactId: string; status: string }[] } }>(
    `/api/sos/${encodeURIComponent(mapping.serverId)}`,
  );
  if (!res.ok) return [];
  const toLocal = await serverToLocalContactIds(await recipientsOf(recordId));
  return (res.data.event?.deliveries ?? [])
    .filter((d) => d.status === 'delivered')
    .map((d) => toLocal.get(d.contactId))
    .filter((id): id is string => typeof id === 'string');
}
export interface CompleteSosOptions {
  /** Server reports the SMS provider is configured (`/api/health`). */
  providerConfigured: boolean;
  signedIn: boolean;
  /** Guardian (Web Push) alerts may exist, so notify even when no SMS recipients are selected. */
  guardianAlerts?: boolean;
  /** Injected for tests; defaults to the real provider call. */
  notify?: (recordId: string) => Promise<ProviderSendOutcome>;
}
export interface CompletedSos {
  record: SosRecord;
  /** null when no automatic provider send was attempted. */
  auto: ProviderSendOutcome | null;
}
/** True only for a real (non-test) SOS with a configured provider and a signed-in user. */
export function shouldAutoNotify(ready: Pick<SosReady, 'isTest'>, opts: Pick<CompleteSosOptions, 'providerConfigured' | 'signedIn'>): boolean {
  return !ready.isTest && opts.providerConfigured && opts.signedIn;
}
/**
 * Called once when the countdown has completed (never after a cancel). Records the event and, when the
 * provider is configured and the user is signed in, calls the notify endpoint exactly once. Test Mode never sends.
 */
export async function completeSos(ready: SosReady, recipientContactIds: string[], opts: CompleteSosOptions): Promise<CompletedSos> {
  const record = await finalizeSos(ready, recipientContactIds);
  if (!shouldAutoNotify(ready, opts) || (recipientContactIds.length === 0 && !opts.guardianAlerts)) return { record, auto: null };
  const auto = await (opts.notify ?? sendSosViaProvider)(record.id).catch((): ProviderSendOutcome => ({ ok: false, code: 'network_error' }));
  return { record, auto };
}
/** How a finished SOS reaches the contacts. */
export type SosDeliveryPlan =
  /** Test Mode: nothing is sent or opened. */
  | 'test'
  /** SHEGUARD sends through the SMS provider automatically. */
  | 'provider'
  /** The phone's SMS app opens with the message ready; the user taps Send. */
  | 'phone_sms'
  /** No SMS app on this device: tell the user to use their phone. */
  | 'desktop'
  /** No recipients selected. */
  | 'none';
export function planSosDelivery(input: {
  isTest: boolean;
  providerConfigured: boolean;
  signedIn: boolean;
  recipientCount: number;
  smsCapable: boolean;
}): SosDeliveryPlan {
  if (input.isTest) return 'test';
  if (input.recipientCount === 0) return 'none';
  if (input.providerConfigured && input.signedIn) return 'provider';
  return input.smsCapable ? 'phone_sms' : 'desktop';
}
