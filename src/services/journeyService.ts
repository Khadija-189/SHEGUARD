import { getDb, getRecord } from '../store/db';
import { trackEvent } from './analyticsService';
import { getSettings } from '../store/localStorage';
import type { Journey } from '../types';
import { apiGet } from './apiClient';
import { enqueue } from './syncService';
import { isNonEmpty, limitText } from '../utils/validation';

export const MAX_TEXT_LENGTH = 200;
export const MAX_NOTES_LENGTH = 1000;

export interface JourneyInput {
  start: string;
  destination: string;
  /** ISO date */
  date: string;
  /** HH:mm */
  departureTime: string;
  /** HH:mm */
  arrivalTime: string;
  emergencyContactId?: string;
  notes?: string;
  buddyName?: string;
}

export type JourneyField = 'start' | 'destination' | 'arrivalTime';
export type JourneyFieldErrors = Partial<
  Record<JourneyField, 'start_required' | 'destination_required' | 'arrival_before_departure'>
>;

export type JourneyResult =
  | { ok: true; journey: Journey }
  | { ok: false; errors: JourneyFieldErrors };

/**
 * Accept iff start and destination are non-empty and arrival is not earlier
 * than departure on the same date (Req 15.2). Times are zero-padded HH:mm, so
 * string comparison orders them correctly.
 */
export function validateJourney(input: JourneyInput): JourneyFieldErrors {
  const errors: JourneyFieldErrors = {};
  if (!isNonEmpty(input.start)) errors.start = 'start_required';
  if (!isNonEmpty(input.destination)) errors.destination = 'destination_required';
  if (input.departureTime && input.arrivalTime && input.arrivalTime < input.departureTime) {
    errors.arrivalTime = 'arrival_before_departure';
  }
  return errors;
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `j_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** Validate and save a Journey as active (Req 15.1). */
export async function createJourney(input: JourneyInput): Promise<JourneyResult> {
  const errors = validateJourney(input);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const buddy = input.buddyName?.trim();
  const journey: Journey = {
    id: newId(),
    start: limitText(input.start.trim(), MAX_TEXT_LENGTH),
    destination: limitText(input.destination.trim(), MAX_TEXT_LENGTH),
    date: input.date,
    departureTime: input.departureTime,
    arrivalTime: input.arrivalTime,
    emergencyContactId: input.emergencyContactId ?? '',
    notes: limitText((input.notes ?? '').trim(), MAX_NOTES_LENGTH),
    ...(buddy ? { buddyName: limitText(buddy, 100) } : {}),
    status: 'active',
    checkIns: [],
  };
  const db = await getDb();
  await db.put('journeys', journey);
  await enqueue('journey', journey.id, 'create');
  trackEvent('journey_started');
  return { ok: true, journey };
}

export type ChecklistItemId =
  | 'tellSomeone'
  | 'chargePhone'
  | 'shareLocation'
  | 'knowEmergencyNumbers'
  | 'planTransport'
  | 'stayAware'
  | 'arrangeCheckIn';

export interface ChecklistItem {
  id: ChecklistItemId;
  text: string;
}

/**
 * Generic preparation checklist (Req 15.3). It is the same for every journey
 * and makes no claim about route safety and uses no crime statistics (15.8).
 */
export function generateChecklist(_journey?: Pick<Journey, 'start' | 'destination'>): ChecklistItem[] {
  return [
    { id: 'tellSomeone', text: 'Tell a trusted person where you are going and when you expect to arrive.' },
    { id: 'chargePhone', text: 'Charge your phone and carry a power bank if you can.' },
    { id: 'shareLocation', text: 'Consider sharing your live location with a trusted contact.' },
    { id: 'knowEmergencyNumbers', text: 'Keep emergency numbers and your trusted contacts easy to reach.' },
    { id: 'planTransport', text: 'Plan how you will travel and how you will get home.' },
    { id: 'stayAware', text: 'Keep your belongings close and stay aware of your surroundings.' },
    { id: 'arrangeCheckIn', text: 'Decide when you will check in with someone you trust.' },
  ];
}

/** Record a "Mark safe" check-in with the current timestamp (Req 15.5). */
export async function recordCheckIn(id: string): Promise<Journey> {
  const existing = await getRecord('journeys', id);
  if (!existing) throw new Error('Journey not found');
  const updated: Journey = {
    ...existing,
    checkIns: [...existing.checkIns, { timestamp: new Date().toISOString() }],
  };
  const db = await getDb();
  await db.put('journeys', updated);
  await enqueue('journey', id, 'update');
  return updated;
}

/** Set status to "ended" (Req 15.6). Callers must stop reminders. */
export async function endJourney(id: string): Promise<Journey> {
  const existing = await getRecord('journeys', id);
  if (!existing) throw new Error('Journey not found');
  const updated: Journey = { ...existing, status: 'ended' };
  const db = await getDb();
  await db.put('journeys', updated);
  await enqueue('journey', id, 'update');
  return updated;
}

export async function getJourney(id: string): Promise<Journey | undefined> {
  return (await getRecord('journeys', id)) as Journey | undefined;
}

/** All journeys, newest first. */
export async function listJourneys(): Promise<Journey[]> {
  const db = await getDb();
  const all = (await db.getAll('journeys')) as Journey[];
  return all.sort((a, b) => `${b.date}T${b.departureTime}`.localeCompare(`${a.date}T${a.departureTime}`));
}

/** Check-in reminder interval in milliseconds, from Settings (Req 15.4). */
export function getReminderIntervalMs(): number {
  const minutes = getSettings().checkInIntervalMinutes;
  const safe = Number.isFinite(minutes) && minutes > 0 ? minutes : 15;
  return safe * 60_000;
}

/**
 * Start in-app reminders for an active journey. They only run while the app is
 * open (Req 15.9). Returns a stop function; call it on "End journey" or unmount.
 */
export function startReminders(onReminder: () => void, intervalMs: number = getReminderIntervalMs()): () => void {
  const handle = setInterval(onReminder, intervalMs);
  return () => clearInterval(handle);
}

export type AiSuggestionResult =
  | { ok: true; suggestion: string }
  | { ok: false; reason: 'unavailable' };

/**
 * Optional AI suggestions via the Backend_Proxy (Req 15.7). Returns
 * `unavailable` on any failure; never throws. The prompt only asks for generic
 * preparation tips and sends no contact details.
 */
export async function getAiSuggestions(journey: Pick<Journey, 'start' | 'destination' | 'date' | 'departureTime'>): Promise<AiSuggestionResult> {
  try {
    const health = await fetch('/api/health');
    if (!health.ok) return { ok: false, reason: 'unavailable' };
    const h = (await health.json()) as { configured?: boolean };
    if (h.configured !== true) return { ok: false, reason: 'unavailable' };
    const content =
      `I am planning a trip from ${journey.start.slice(0, 100)} to ${journey.destination.slice(0, 100)} ` +
      `on ${journey.date} at ${journey.departureTime}. Give a few short, generic preparation tips. ` +
      `Do not say whether the route is safe and do not cite crime statistics.`;
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content }] }),
    });
    if (!res.ok) return { ok: false, reason: 'unavailable' };
    const body = (await res.json()) as { reply?: string };
    if (typeof body.reply !== 'string' || body.reply.length === 0) return { ok: false, reason: 'unavailable' };
    return { ok: true, suggestion: body.reply };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
export interface CheckInJobStatus {
  lastRunAt: string | null;
  outcome: 'ok' | 'error' | null;
}
/** Last Check_In_Job run. Null when signed out, the server has no database, or the request fails. */
export async function fetchCheckInJobStatus(): Promise<CheckInJobStatus | null> {
  const r = await apiGet<Partial<CheckInJobStatus> | null>('/api/cron/status');
  if (!r.ok || !r.data || typeof r.data !== 'object') return null;
  const at = typeof r.data.lastRunAt === 'string' && !Number.isNaN(Date.parse(r.data.lastRunAt)) ? r.data.lastRunAt : null;
  return { lastRunAt: at, outcome: r.data.outcome === 'ok' || r.data.outcome === 'error' ? r.data.outcome : null };
}

/** "5 minutes ago" style text in the current UI language. */
export function formatRelativeTime(iso: string, now = Date.now(), locale?: string): string {
  const diffSec = Math.round((Date.parse(iso) - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf.format(0, 'minute');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  return rtf.format(Math.round(diffSec / 86400), 'day');
}
