import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminPage from './AdminPage';

const auth = vi.hoisted(() => ({ value: { status: 'signedIn', user: { id: 'me', email: 'me@x.org', role: 'admin' } } as { status: string; user: unknown } }));
vi.mock('../store/AuthContext', () => ({ useAuth: () => auth.value }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const calls: { url: string; method: string; body?: string }[] = [];
let handler: (url: string, method: string) => Response;

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/:section" element={<AdminPage />} />
      </Routes>
    </MemoryRouter>,
  );
}
const setUser = (role: string | null) => {
  auth.value = role ? { status: 'signedIn', user: { id: 'me', email: 'me@x.org', role } } : { status: 'signedOut', user: null };
};

beforeEach(() => {
  calls.length = 0;
  document.cookie = 'sg_csrf=tok';
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body as string | undefined });
    return handler(url, method);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setUser('admin');
});

describe('AdminPage access gating', () => {
  it.each([['user'], [null]])('shows no access for %s and makes no API calls', (role) => {
    setUser(role);
    handler = () => json({});
    renderAt('/admin');
    expect(screen.getByText('You do not have access')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
  it('support sees only Tickets', async () => {
    setUser('support');
    handler = () => json({ tickets: [] });
    renderAt('/admin/users');
    expect(await screen.findByText('No tickets')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
    expect(calls.every((c) => c.url.startsWith('/api/admin/tickets'))).toBe(true);
  });
  it('overview shows service states, DB reachability and last cron run', async () => {
    handler = () => json({ services: { database: 'configured', llm: 'not_configured' }, scheduler: 'configured', databaseReachability: 'reachable', lastCheckInRun: null });
    renderAt('/admin');
    expect(await screen.findByText('reachable')).toBeInTheDocument();
    expect(screen.getByText('not_configured')).toBeInTheDocument();
    expect(screen.getByTestId('last-cron')).toHaveTextContent('never run');
  });
});

const user = { id: 'u1', email: 'a@x.org', role: 'user', status: 'active', createdAt: '2025-01-01T00:00:00Z', emailVerified: true };
const usersList = () => json({ users: [user], total: 1, limit: 20, offset: 0 });

describe('Users section', () => {
  it('suspends after confirm using the right endpoint', async () => {
    handler = (_u, m) => (m === 'POST' ? json({ ok: true }) : usersList());
    renderAt('/admin/users');
    fireEvent.click(await screen.findByRole('button', { name: 'Suspend' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/api/admin/users/u1/suspend')).toBe(true));
  });
  it('changes role via PATCH and shows 409 cannot_modify_self', async () => {
    handler = (_u, m) => (m === 'PATCH' ? json({ error: 'cannot_modify_self' }, 409) : usersList());
    renderAt('/admin/users');
    fireEvent.change(await screen.findByLabelText('Role for a@x.org'), { target: { value: 'admin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change role' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/cannot suspend or demote your own/)).toBeInTheDocument();
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.url).toBe('/api/admin/users/u1/role');
    expect(JSON.parse(patch.body!)).toEqual({ role: 'admin' });
  });
  it('shows last_admin 409 on reactivate flow', async () => {
    handler = (_u, m) => (m === 'POST' ? json({ error: 'last_admin' }, 409) : usersList());
    renderAt('/admin/users');
    fireEvent.click(await screen.findByRole('button', { name: 'Suspend' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/no active admin/)).toBeInTheDocument();
  });
});

describe('Plans and analytics', () => {
  it('every plan shows the billing not configured label', async () => {
    const plan = (name: string) => ({ name, girlAiDailyLimit: 1, maxContacts: 2, billing: 'not_configured', billingStatus: 'Planned – not implemented' });
    handler = () => json({ billing: 'not_configured', plans: [plan('Free'), plan('Premium'), plan('Organization')] });
    renderAt('/admin/plans');
    await screen.findByTestId('admin-plan-Free');
    expect(screen.getAllByText('Billing: not configured – no payments are taken')).toHaveLength(3);
  });
  it('renders analytics aggregates', async () => {
    handler = () => json({
      windowDays: 30, generatedAt: 't', users: { total: 12, emailVerified: 9, suspended: 1 },
      signupsPerDay: [{ day: '2025-01-01', count: 3 }], activeSessions: 4,
      behaviour: { basis: 'analytics_consent_granted', consentedUsers: 5, sosEventsByMode: { real: 2, test: 7 }, journeysByStatus: { completed: 6 }, journeysTotal: 6 },
    });
    renderAt('/admin/analytics');
    expect(await screen.findByText('Total users: 12')).toBeInTheDocument();
    expect(screen.getByText('2025-01-01')).toBeInTheDocument();
    expect(screen.getByText('Journeys total: 6')).toBeInTheDocument();
    expect(screen.getByText('completed')).toBeInTheDocument();
  });
});
