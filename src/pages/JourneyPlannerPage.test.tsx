import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import JourneyPlannerPage from './JourneyPlannerPage';

const services = (routing: string) => ({
  database: 'configured', llm: 'not_configured', vision: 'not_configured', notification: 'not_configured',
  email: 'not_configured', storage: 'not_configured', routing,
});
interface Extra { scheduler?: string; notification?: string; status?: unknown }
function stubFetch(routing: string, route?: unknown, extra: Extra = {}) {
  const calls: { url: string; body?: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { body?: string }) => {
    calls.push({ url, body: init?.body });
    if (url === '/api/cron/status') {
      if (!extra.status) return { ok: false, status: 401, headers: new Headers(), json: async () => ({ error: 'unauthenticated' }) };
      return { ok: true, status: 200, headers: new Headers(), json: async () => extra.status };
    }
    const svc = { ...services(routing), notification: extra.notification ?? 'not_configured', sms: extra.notification ?? 'not_configured' };
    const body = url === '/api/health' ? { configured: true, services: svc, scheduler: extra.scheduler ?? 'not_configured', version: '1', time: 't' } : route;
    return { ok: true, status: 200, json: async () => body };
  }));
  return calls;
}
const renderPage = () => render(<MemoryRouter><JourneyPlannerPage /></MemoryRouter>);
afterEach(() => vi.unstubAllGlobals());

describe('JourneyPlannerPage route preview', () => {
  it('shows "Route preview not configured" when routing is not configured', async () => {
    stubFetch('not_configured');
    renderPage();
    expect(await screen.findByText('Route preview not configured')).toBeTruthy();
    expect(screen.queryByText(/Get route estimate/)).toBeNull();
  });

  it('shows distance, duration and the non-safety label when configured', async () => {
    const calls = stubFetch('configured', { status: 'ok', distanceMeters: 2500, durationSeconds: 1800 });
    renderPage();
    const [start, dest] = await screen.findAllByLabelText(/coordinates/i);
    fireEvent.change(start!, { target: { value: '51.5,-0.12' } });
    fireEvent.change(dest!, { target: { value: '51.6,-0.1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get route estimate' }));
    await waitFor(() => expect(screen.getByTestId('route-result')).toBeTruthy());
    expect(screen.getByText(/2\.5 km/)).toBeTruthy();
    expect(screen.getByText(/30 min/)).toBeTruthy();
    expect(screen.getByText('Route estimate from the configured routing service – not a safety rating')).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/routing/route')).toBe(true);
  });

  it('rejects malformed coordinates without calling the routing API', async () => {
    const calls = stubFetch('configured');
    renderPage();
    await screen.findAllByLabelText(/coordinates/i);
    fireEvent.click(screen.getByRole('button', { name: 'Get route estimate' }));
    expect(await screen.findByText(/latitude,longitude/)).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/routing/route')).toBe(false);
  });
});

describe('JourneyPlannerPage missed check-in alerts status', () => {
  it('shows nothing about the server job when signed out', async () => {
    stubFetch('not_configured');
    renderPage();
    await screen.findByText('Route preview not configured');
    expect(screen.queryByTestId('missed-checkin-status')).toBeNull();
  });

  it('shows "awaiting configuration" when the scheduler or provider is missing', async () => {
    stubFetch('not_configured', undefined, { scheduler: 'configured', notification: 'not_configured', status: { lastRunAt: null, outcome: null } });
    renderPage();
    expect(await screen.findByText('Missed check-in alerts are not switched on for this deployment yet')).toBeTruthy();
    expect(screen.getByText('Check-in reminders only appear while this app is open.')).toBeTruthy();
  });

  it('shows the relative last run time and the Hobby note when configured', async () => {
    const lastRunAt = new Date(Date.now() - 2 * 3600_000).toISOString();
    stubFetch('not_configured', undefined, { scheduler: 'configured', notification: 'configured', status: { lastRunAt, outcome: 'ok' } });
    renderPage();
    expect(await screen.findByTestId('missed-last-run')).toHaveProperty('textContent', 'Missed check-in alerts: last checked 2 hours ago');
    expect(screen.getByText(/runs once per day/)).toBeTruthy();
    expect(screen.getByText('Check-in reminders only appear while this app is open.')).toBeTruthy();
  });
});
