import 'fake-indexeddb/auto';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthStatus } from '../store/AuthContext';

let authStatus: AuthStatus = 'signedOut';
vi.mock('../store/AuthContext', () => ({ useAuth: () => ({ status: authStatus, user: null }) }));
const { default: GirlAiPage } = await import('./GirlAiPage');

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const calls: string[] = [];
let memoryConsent: 'granted' | 'not_set';

beforeEach(() => {
  window.localStorage.clear();
  authStatus = 'signedOut';
  memoryConsent = 'granted';
  calls.length = 0;
  document.cookie = 'sg_csrf=tok';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      if (url === '/api/health') return json(200, { configured: false });
      if (url === '/api/users/consents') {
        return json(200, { consents: [{ purpose: 'ai_memory', state: memoryConsent, policyVersion: null, updatedAt: null }] });
      }
      if (url === '/api/memory' && method === 'GET') return json(200, { items: [], proposals: [] });
      if (url === '/api/memory/proposals') {
        return json(201, { item: { id: 'p1', category: 'other', text: 'x', sensitive: false, status: 'proposed', approvedAt: null, createdAt: '' } });
      }
      if (url === '/api/conversations') return json(200, { conversations: [] });
      return json(404, {});
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const renderPage = () => render(<MemoryRouter><GirlAiPage /></MemoryRouter>);

describe('GirlAiPage', () => {
  it('signed out: local demo label, cycle link, and sign-in messages for image, history and memory', async () => {
    renderPage();
    expect(screen.getByTestId('mode-label')).toHaveTextContent(/local demo/i);
    expect(screen.getByRole('link', { name: 'Cycle tracker' })).toHaveAttribute('href', '/cycle');
    expect(screen.getByTestId('image-signed-out')).toHaveTextContent(/Sign in/);
    expect(screen.getByTestId('history-signed-out')).toBeInTheDocument();
    expect(screen.getByTestId('memory-signed-out')).toBeInTheDocument();
    expect(screen.getByTestId('save-conversations-toggle')).not.toBeChecked();
  });

  it('signed out: "remember that ..." stores nothing and asks to sign in', async () => {
    renderPage();
    await userEvent.type(screen.getByLabelText('Your message'), 'remember that I like tea');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/please sign in first/i)).toBeInTheDocument();
    expect(calls.some((c) => c.includes('/api/memory'))).toBe(false);
  });

  it('signed in: "remember that ..." creates a proposal only, never an approval', async () => {
    authStatus = 'signedIn';
    renderPage();
    expect(screen.getByTestId('image-section')).not.toHaveTextContent(/Sign in to attach/);
    await userEvent.type(screen.getByLabelText('Your message'), 'Remember that I walk home at 6pm');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/will not remember it until you approve it/i)).toBeInTheDocument();
    expect(calls).toContain('POST /api/memory/proposals');
    await waitFor(() => expect(calls.some((c) => /approve/.test(c))).toBe(false));
  });

  it('signed in without memory consent: no proposal is created', async () => {
    authStatus = 'signedIn';
    memoryConsent = 'not_set';
    renderPage();
    await userEvent.type(screen.getByLabelText('Your message'), 'remember that I like tea');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/Memory is off. Turn on/)).toBeInTheDocument();
    expect(calls).not.toContain('POST /api/memory/proposals');
  });
});
