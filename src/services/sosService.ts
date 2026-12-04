import { getRecord, putRecord } from '../store/db';
import { trackEvent } from './analyticsService';
import { getSettings } from '../store/localStorage';
import { getLanguage, type Language } from './i18nService';
import type { SosLocation, SosRecord } from '../types';
import { enqueue } from './syncService';
import type { LocationResult } from './locationService';
import { listContacts } from './contactsService';
import { accountName } from './profileService';
import { getBatteryPercent } from './deviceService';
import { captureLocation } from './sosLocation';

/** Allowed values of the optional pocket-tap protection. 0 = Off (default): one tap sends immediately. */
export const COUNTDOWN_OPTIONS = [0, 3, 5, 10] as const;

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
  /** Battery percentage (0-100), shown when known. */
  battery?: number | null;
}
const FALLBACK_NAME: Record<Language, string> = {
  en: 'a SHEGUARD user',
  ur: 'ایک شیگارڈ صارف',
  'ur-roman': 'ek SHEGUARD user',
};
function senderName(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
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
  // Account name first, then the name saved on this device, then a neutral fallback.
  const name = senderName(options.name ?? (accountName() || getSettings().sosName)) || FALLBACK_NAME[lang];
  const loc = toSosLocation(location);
  const time = hhmm(options.now ?? new Date());
  const acc = loc ? Math.max(1, Math.round(loc.accuracy)) : 0;
  const bat = typeof options.battery === 'number' ? Math.round(options.battery) : null;
  const batteryNote = bat === null ? '' : lang === 'ur' ? ` بیٹری: ${bat}%۔` : ` Battery: ${bat}%.`;
  return composeBase(lang, name, loc, acc, time) + batteryNote;
}
function composeBase(lang: Language, name: string, loc: SosLocation | null, acc: number, time: string): string {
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
/** Countdown from Settings: 0 (Off, default), 3, 5 or 10 seconds. Anything else counts as Off. */
export function getCountdownSeconds(): number {
  const v = getSettings().sosCountdown;
  return (COUNTDOWN_OPTIONS as readonly number[]).includes(v) ? v : 0;
}

export function isTestMode(): boolean {
  return getSettings().testModeEnabled === true;
}

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `s_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** The message and defaults produced once the flow reaches "ready". */
export interface SosReady {
  message: string;
  location: SosLocation | null;
  battery: number | null;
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
  /** Defaults to a fresh fix, then the last known position (works without a connection). */
  getLocation?: () => Promise<LocationResult | SosLocation | null>;
}

export interface SosFlowHandle {
  /** Cancelling during the countdown stops it and prepares nothing (Req 6.4). */
  cancel: () => void;
  done: Promise<SosOutcome>;
}

/**
 * Run the flow from the tap: (counting, only when the optional countdown is on) → locating → ready. Nothing is persisted or opened here; call
 * `finalizeSos` to record the activation. Location denial or failure continues
 * without coordinates (Req 6.6).
 */
export function runSosFlow(options: RunSosOptions = {}): SosFlowHandle {
  const seconds = options.countdownSeconds ?? getCountdownSeconds();
  const testMode = options.testMode ?? isTestMode();
  const emit = (s: SosState): void => options.onStateChange?.(s);
  const getLocation = options.getLocation ?? captureLocation;

  let timer: ReturnType<typeof setInterval> | undefined;
  let cancelled = false;
  let resolveCancel: (() => void) | undefined;

  const cancelled$ = new Promise<'cancelled'>((resolve) => {
    resolveCancel = () => resolve('cancelled');
  });

  const countdown = new Promise<'elapsed'>((resolve) => {
    // Off (the default): one tap sends immediately, there is nothing to count.
    if (seconds <= 0) {
      resolve('elapsed');
      return;
    }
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
    const battery = testMode ? null : await getBatteryPercent();
    const ready: SosReady = {
      message: composeSosMessage(location, { battery }),
      location,
      battery,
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
export async function finalizeSos(
  ready: SosReady,
  recipientContactIds: string[],
  options: { id?: string; alert?: SosRecord['alert']; sync?: boolean } = {},
): Promise<SosRecord> {
  const record: SosRecord = {
    id: options.id ?? newId(),
    createdAt: new Date().toISOString(),
    status: ready.isTest ? 'test' : 'prepared',
    location: ready.location,
    recipientContactIds: ready.isTest ? [] : recipientContactIds,
    message: ready.message,
    ...(ready.isTest ? {} : { battery: ready.battery, ...(options.alert ? { alert: options.alert } : {}) }),
  };
  await putRecord('sosRecords', record);
  // A real alert of a signed-in user is created on the server by the SOS outbox, not by the sync queue.
  if (options.sync !== false) await enqueue('sos', record.id, 'create');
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
