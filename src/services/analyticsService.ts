/**
 * First-party, consent-gated usage events (Req 23.10). No third-party trackers.
 *
 * Nothing is sent unless ALL of these hold at send time: the user is signed in, the browser does not
 * signal Do Not Track or Global Privacy Control, and the user's latest `analytics` consent is granted.
 * Events hold only an allowlisted name (and a route name for page views): no free text, ids, query
 * strings, coordinates or message content. Calls never block the UI and never throw.
 */
import { apiPost } from './apiClient';
import { getConsents } from './accountService';
import { routeNameFor, type AnalyticsEventName } from '../shared/analyticsEvents';

export const BATCH_SIZE = 20;
export const FLUSH_DELAY_MS = 5000;
const CONSENT_TTL_MS = 30_000;
const MAX_QUEUE = 100;

interface QueuedEvent {
  name: AnalyticsEventName;
  route?: ReturnType<typeof routeNameFor>;
}

let signedIn = false;
let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let consentCache: { granted: boolean; at: number } | undefined;

/** True when the browser asks not to be tracked (Do Not Track or Global Privacy Control). */
export function isTrackingOptedOut(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  const win = (typeof window === 'undefined' ? {} : window) as { doNotTrack?: string };
  return (
    nav.globalPrivacyControl === true ||
    nav.doNotTrack === '1' ||
    nav.doNotTrack === 'yes' ||
    nav.msDoNotTrack === '1' ||
    win.doNotTrack === '1'
  );
}

/** Called by the auth layer. Signing out clears anything queued. */
export function setAnalyticsSignedIn(value: boolean): void {
  signedIn = value;
  consentCache = undefined;
  if (!value) clearQueue();
}

/** Forget the cached consent so the next flush re-checks it (call after a consent change). */
export function resetAnalyticsConsentCache(): void {
  consentCache = undefined;
}

function clearQueue(): void {
  queue = [];
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

async function hasAnalyticsConsent(): Promise<boolean> {
  const now = Date.now();
  if (consentCache && now - consentCache.at < CONSENT_TTL_MS) return consentCache.granted;
  const res = await getConsents();
  const granted = res.ok && res.data.consents.some((c) => c.purpose === 'analytics' && c.state === 'granted');
  consentCache = { granted, at: now };
  return granted;
}

/** Sends queued events if every gate passes; otherwise discards them. Never throws. */
export async function flushAnalytics(): Promise<void> {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  const batch = queue.splice(0, queue.length);
  if (batch.length === 0) return;
  try {
    if (!signedIn || isTrackingOptedOut() || !(await hasAnalyticsConsent())) return;
    for (let i = 0; i < batch.length; i += BATCH_SIZE) {
      await apiPost('/api/analytics/events', { events: batch.slice(i, i + BATCH_SIZE) });
    }
  } catch {
    // Analytics must never affect the app.
  }
}

/** Queue one event. Synchronous, cheap, and a no-op unless signed in and not opted out. */
export function trackEvent(name: Exclude<AnalyticsEventName, 'page_view'>): void {
  enqueue({ name });
}

/** Queue a page view for a pathname. Only the coarse route name is kept; query strings are dropped. */
export function trackPageView(pathname: string): void {
  enqueue({ name: 'page_view', route: routeNameFor(pathname) });
}

function enqueue(event: QueuedEvent): void {
  if (!signedIn || isTrackingOptedOut()) return;
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push(event);
  if (queue.length >= BATCH_SIZE) void flushAnalytics();
  else if (timer === undefined) timer = setTimeout(() => void flushAnalytics(), FLUSH_DELAY_MS);
}

/** Test helper. */
export function resetAnalyticsForTests(): void {
  signedIn = false;
  consentCache = undefined;
  clearQueue();
}
