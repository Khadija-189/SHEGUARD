/** Single source of truth for first-party analytics events (client sends, server enforces). No free text, ever. */
export const FEATURE_EVENTS = [
  'sos_test_run',
  'journey_started',
  'girl_ai_message',
  'cycle_record_added',
] as const;
export const ANALYTICS_EVENT_NAMES = ['page_view', ...FEATURE_EVENTS] as const;
export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number];

/** Route names that may be reported with page_view (path only, no query string, no ids). */
export const ANALYTICS_ROUTES = [
  'home', 'features', 'how-it-works', 'safety', 'privacy-and-security', 'about', 'contact', 'faq', 'pricing',
  'login', 'signup', 'dashboard', 'sos', 'girl-ai', 'cycle', 'journey', 'emergency-services', 'contacts',
  'safety-center', 'safe-places', 'incident-documentation', 'history', 'settings', 'support', 'other',
] as const;

/** Smallest group an admin aggregate may show; smaller counts are displayed as '<5'. */
export const MIN_GROUP_SIZE = 5;

export interface AnalyticsEvent {
  name: AnalyticsEventName;
}

/** Maps a pathname to a coarse, id-free route name. */
export function routeNameFor(pathname: string): (typeof ANALYTICS_ROUTES)[number] {
  const first = (pathname.split('?')[0] ?? '').split('#')[0]!.split('/').filter(Boolean)[0] ?? '';
  if (first === '') return 'home';
  if ((ANALYTICS_ROUTES as readonly string[]).includes(first)) return first as (typeof ANALYTICS_ROUTES)[number];
  return 'other';
}
