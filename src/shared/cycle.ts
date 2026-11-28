/**
 * Pure cycle-tracker logic shared by the API and the client: date validation, the symptom list,
 * the estimate and the "consider speaking to a healthcare professional" suggestion.
 * No I/O. Nothing here diagnoses, names a medication or gives a dose.
 */

/** Exact label required on every prediction (Req 14.5). */
export const ESTIMATE_LABEL = 'Estimate only – not a medical diagnosis';
export const ESTIMATE_DISCLAIMER = 'This is an estimate, not a guarantee, and not medical advice.';
export const CONSULT_MESSAGE = 'Consider speaking to a healthcare professional about this.';

/** Documented symptom list (Req 14.7). The `CONCERNING_SYMPTOMS` subset triggers the consultation suggestion. */
export const CYCLE_SYMPTOMS = [
  'cramps',
  'headache',
  'fatigue',
  'mood_changes',
  'bloating',
  'nausea',
  'back_pain',
  'breast_tenderness',
  'spotting',
  'severe_pain',
  'very_heavy_bleeding',
  'passing_large_clots',
  'fainting',
  'fever',
  'bleeding_between_periods',
] as const;
export type CycleSymptom = (typeof CYCLE_SYMPTOMS)[number];

export const CONCERNING_SYMPTOMS: readonly CycleSymptom[] = [
  'severe_pain',
  'very_heavy_bleeding',
  'passing_large_clots',
  'fainting',
  'fever',
  'bleeding_between_periods',
];

export const CYCLE_FLOWS = ['spotting', 'light', 'medium', 'heavy', 'very_heavy'] as const;
export type CycleFlow = (typeof CYCLE_FLOWS)[number];

export const CYCLE_NOTES_MAX = 1000;
export const MAX_SYMPTOMS = 20;
/** A period longer than this many days is rejected as an obvious input mistake. */
export const MAX_PERIOD_DAYS = 31;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(v: string): boolean {
  if (!ISO_DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type CycleDateField = 'startDate' | 'endDate';
export type CycleDateError = 'invalid_date' | 'date_in_future' | 'end_before_start' | 'period_too_long';

/**
 * Property 10. Accepted iff both dates are real calendar dates, neither is more than one day after
 * `today`, and the end date is absent or not earlier than the start (and within MAX_PERIOD_DAYS).
 * Returns field-specific machine codes; an empty object means accepted.
 */
export function validateCycleDates(
  startDate: string,
  endDate: string | null | undefined,
  today: string,
): Partial<Record<CycleDateField, CycleDateError>> {
  const errors: Partial<Record<CycleDateField, CycleDateError>> = {};
  const limit = addDays(today, 1);
  if (!isValidIsoDate(startDate)) errors.startDate = 'invalid_date';
  else if (startDate > limit) errors.startDate = 'date_in_future';
  if (endDate !== null && endDate !== undefined) {
    if (!isValidIsoDate(endDate)) errors.endDate = 'invalid_date';
    else if (endDate > limit) errors.endDate = 'date_in_future';
    else if (!errors.startDate && endDate < startDate) errors.endDate = 'end_before_start';
    else if (!errors.startDate && daysBetween(startDate, endDate) >= MAX_PERIOD_DAYS) errors.endDate = 'period_too_long';
  }
  return errors;
}

export interface CycleEntry {
  startDate: string;
  endDate?: string | null;
  symptoms?: readonly string[];
  flow?: string | null;
}

export type CycleEstimate =
  | { status: 'insufficient_data'; recordsNeeded: number; recordCount: number; label: string; disclaimer: string }
  | {
      status: 'ok';
      recordCount: number;
      averageCycleLengthDays: number;
      /** Population standard deviation of the recorded cycle lengths, one decimal. */
      variabilityDays: number;
      shortestCycleDays: number;
      longestCycleDays: number;
      lastPeriodStart: string;
      nextPeriod: { estimated: string; earliest: string; latest: string };
      label: string;
      disclaimer: string;
    };

export const MIN_RECORDS_FOR_ESTIMATE = 3;

/**
 * Property 11. Needs >= 3 records. The estimate is the last start plus the rounded mean interval
 * between consecutive starts; the window always contains the estimate and spans at least the
 * shortest to longest recorded interval, widened by the variability. Always a range, always labelled.
 */
export function estimateNextPeriod(entries: readonly CycleEntry[]): CycleEstimate {
  const starts = [...new Set(entries.map((e) => e.startDate))].sort();
  if (starts.length < MIN_RECORDS_FOR_ESTIMATE) {
    return {
      status: 'insufficient_data',
      recordsNeeded: MIN_RECORDS_FOR_ESTIMATE,
      recordCount: starts.length,
      label: ESTIMATE_LABEL,
      disclaimer: ESTIMATE_DISCLAIMER,
    };
  }
  const intervals: number[] = [];
  for (let i = 1; i < starts.length; i++) intervals.push(daysBetween(starts[i - 1]!, starts[i]!));
  const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  const average = Math.round(mean);
  const variance = intervals.reduce((a, b) => a + (b - mean) ** 2, 0) / intervals.length;
  const sd = Math.sqrt(variance);
  const half = Math.max(2, Math.ceil(sd));
  const shortest = Math.min(...intervals);
  const longest = Math.max(...intervals);
  const last = starts[starts.length - 1]!;
  return {
    status: 'ok',
    recordCount: starts.length,
    averageCycleLengthDays: average,
    variabilityDays: Math.round(sd * 10) / 10,
    shortestCycleDays: shortest,
    longestCycleDays: longest,
    lastPeriodStart: last,
    nextPeriod: {
      estimated: addDays(last, average),
      earliest: addDays(last, Math.min(shortest, average - half)),
      latest: addDays(last, Math.max(longest, average + half)),
    },
    label: ESTIMATE_LABEL,
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}

export type ConsultReason =
  | 'concerning_symptoms'
  | 'very_heavy_flow'
  | 'short_cycles'
  | 'long_cycles'
  | 'long_gap'
  | 'long_period';

export interface ConsultSuggestion {
  suggest: boolean;
  reasons: ConsultReason[];
  /** Present only when `suggest` is true. */
  message?: string;
}

export const SHORT_CYCLE_DAYS = 21;
export const LONG_CYCLE_DAYS = 35;
export const LONG_GAP_DAYS = 90;
export const LONG_PERIOD_DAYS = 10;
const RECENT_RECORDS = 6;

/**
 * Suggests speaking to a healthcare professional from the most recent records (documented rules, Req 14.7):
 * a concerning symptom or a very heavy flow; recent cycles shorter than 21 or longer than 35 days;
 * more than 90 days between starts; a period lasting more than 10 days. It never diagnoses.
 */
export function consultationSuggestion(entries: readonly CycleEntry[]): ConsultSuggestion {
  const recent = [...entries].sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(-RECENT_RECORDS);
  const reasons = new Set<ConsultReason>();
  for (const e of recent) {
    if (e.symptoms?.some((s) => (CONCERNING_SYMPTOMS as readonly string[]).includes(s))) reasons.add('concerning_symptoms');
    if (e.flow === 'very_heavy') reasons.add('very_heavy_flow');
    if (e.endDate && daysBetween(e.startDate, e.endDate) + 1 > LONG_PERIOD_DAYS) reasons.add('long_period');
  }
  for (let i = 1; i < recent.length; i++) {
    const gap = daysBetween(recent[i - 1]!.startDate, recent[i]!.startDate);
    if (gap > LONG_GAP_DAYS) reasons.add('long_gap');
    else if (gap > LONG_CYCLE_DAYS) reasons.add('long_cycles');
    else if (gap > 0 && gap < SHORT_CYCLE_DAYS) reasons.add('short_cycles');
  }
  const list = [...reasons];
  return list.length ? { suggest: true, reasons: list, message: CONSULT_MESSAGE } : { suggest: false, reasons: [] };
}
