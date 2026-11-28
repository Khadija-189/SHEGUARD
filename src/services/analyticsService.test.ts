import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getConsents = vi.fn();
const apiPost = vi.fn();
vi.mock('./accountService', () => ({ getConsents: (...a: unknown[]) => getConsents(...a) }));
vi.mock('./apiClient', () => ({ apiPost: (...a: unknown[]) => apiPost(...a) }));

import {
  flushAnalytics,
  isTrackingOptedOut,
  resetAnalyticsForTests,
  setAnalyticsSignedIn,
  trackEvent,
  trackPageView,
} from './analyticsService';
import { ANALYTICS_EVENT_NAMES, MIN_GROUP_SIZE, routeNameFor } from '../shared/analyticsEvents';

const consent = (state: 'granted' | 'revoked') =>
  getConsents.mockResolvedValue({ ok: true, data: { consents: [{ purpose: 'analytics', state }] } });

function setNav(props: Record<string, unknown>) {
  for (const [k, v] of Object.entries(props)) Object.defineProperty(navigator, k, { value: v, configurable: true });
}

beforeEach(() => {
  resetAnalyticsForTests();
  getConsents.mockReset();
  apiPost.mockReset().mockResolvedValue({ ok: true, status: 200, data: { accepted: 1, dropped: 0 } });
  setNav({ doNotTrack: null, globalPrivacyControl: undefined });
});
afterEach(() => vi.useRealTimers());

describe('analyticsService', () => {
  it('sends nothing when signed out', async () => {
    consent('granted');
    trackEvent('sos_test_run');
    await flushAnalytics();
    expect(apiPost).not.toHaveBeenCalled();
    expect(getConsents).not.toHaveBeenCalled();
  });

  it('sends nothing without analytics consent', async () => {
    setAnalyticsSignedIn(true);
    consent('revoked');
    trackEvent('journey_started');
    await flushAnalytics();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('sends a batch of allowlisted, content-free events with consent', async () => {
    setAnalyticsSignedIn(true);
    consent('granted');
    trackPageView('/journey?destination=secret');
    trackEvent('girl_ai_message');
    await flushAnalytics();
    expect(apiPost).toHaveBeenCalledTimes(1);
    expect(apiPost).toHaveBeenCalledWith('/api/analytics/events', {
      events: [{ name: 'page_view', route: 'journey' }, { name: 'girl_ai_message' }],
    });
  });

  it('respects Do Not Track and Global Privacy Control', async () => {
    setAnalyticsSignedIn(true);
    consent('granted');
    setNav({ doNotTrack: '1' });
    expect(isTrackingOptedOut()).toBe(true);
    trackEvent('cycle_record_added');
    await flushAnalytics();
    setNav({ doNotTrack: null, globalPrivacyControl: true });
    expect(isTrackingOptedOut()).toBe(true);
    trackEvent('cycle_record_added');
    await flushAnalytics();
    expect(apiPost).not.toHaveBeenCalled();
    expect(getConsents).not.toHaveBeenCalled();
  });

  it('discards queued events on sign-out and never throws on network errors', async () => {
    setAnalyticsSignedIn(true);
    consent('granted');
    trackEvent('sos_test_run');
    setAnalyticsSignedIn(false);
    await flushAnalytics();
    expect(apiPost).not.toHaveBeenCalled();
    setAnalyticsSignedIn(true);
    apiPost.mockRejectedValue(new Error('boom'));
    trackEvent('sos_test_run');
    await expect(flushAnalytics()).resolves.toBeUndefined();
  });
});

describe('shared analytics definitions', () => {
  it('maps paths to coarse route names without ids or queries', () => {
    expect(routeNameFor('/')).toBe('home');
    expect(routeNameFor('/sos?x=1')).toBe('sos');
    expect(routeNameFor('/reset-password')).toBe('other');
    expect(ANALYTICS_EVENT_NAMES).toContain('page_view');
    expect(MIN_GROUP_SIZE).toBe(5);
  });
});
