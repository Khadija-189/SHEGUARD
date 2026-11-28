import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthStatus } from '../../store/AuthContext';
import { parseRememberRequest } from '../../services/memoryService';

let authStatus: AuthStatus = 'signedIn';
vi.mock('../../store/AuthContext', () => ({ useAuth: () => ({ status: authStatus, user: null }) }));
const { default: MemoryPanel } = await import('./MemoryPanel');

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface Row { id: string; category: string; text: string; sensitive: boolean; status: 'approved' | 'proposed'; approvedAt: string | null; createdAt: string }
let consent: 'granted' | 'not_set' | 'revoked';
let rows: Row[];
let seq = 0;
const calls: string[] = [];

beforeEach(() => {
  authStatus = 'signedIn';
  consent = 'granted';
  rows = [];
  calls.length = 0;
  document.cookie = 'sg_csrf=tok';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url === '/api/users/consents' && method === 'GET') {
        return json(200, { consents: [{ purpose: 'ai_memory', state: consent, policyVersion: null, updatedAt: null }] });
      }
      if (url === '/api/users/consents') {
        consent = body.state;
        if (body.state !== 'granted') rows = rows.filter((r) => r.status === 'approved');
        return json(200, { consent: {} });
      }
      if (consent !== 'granted' && url.startsWith('/api/memory') && method === 'GET') return json(403, { error: 'consent_required' });
      if (url === '/api/memory' && method === 'GET') {
        return json(200, { items: rows.filter((r) => r.status === 'approved'), proposals: rows.filter((r) => r.status === 'proposed') });
      }
      if (url === '/api/memory' && method === 'DELETE') {
        const n = rows.length;
        rows = [];
        return json(200, { ok: true, deleted: n });
      }
      if (url === '/api/memory/proposals') {
        const sensitive = body.category === 'health' || body.category === 'cycle';
        const r: Row = { id: `m${++seq}`, category: body.category, text: body.text, sensitive, status: 'proposed', approvedAt: null, createdAt: new Date().toISOString() };
        rows.push(r);
        return json(201, { item: r });
      }
      const m = /^\/api\/memory\/([^/]+)(?:\/(approve|reject))?$/.exec(url);
      const row = m ? rows.find((r) => r.id === m[1]) : undefined;
      if (!row) return json(404, { error: 'not_found' });
      if (m![2] === 'approve') {
        if (row.sensitive && !body.confirmSensitive) return json(400, { error: 'confirmation_required' });
        row.status = 'approved';
        row.approvedAt = new Date().toISOString();
        return json(200, { item: row });
      }
      if (m![2] === 'reject' || method === 'DELETE') {
        rows = rows.filter((r) => r !== row);
        return json(200, { ok: true });
      }
      if (method === 'PATCH') {
        row.text = body.text;
        return json(200, { item: row });
      }
      return json(404, {});
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('parseRememberRequest', () => {
  it('detects "remember that ..." and flags health topics as sensitive categories', () => {
    expect(parseRememberRequest('Remember that I like tea.')).toEqual({ text: 'I like tea', category: 'other' });
    expect(parseRememberRequest('please remember my period started Monday')).toMatchObject({ category: 'health' });
    expect(parseRememberRequest('Do you remember that?')).toBeNull();
    expect(parseRememberRequest('hello')).toBeNull();
  });
});

describe('MemoryPanel', () => {
  it('signed out: explains memory needs an account and calls no API', () => {
    authStatus = 'signedOut';
    render(<MemoryPanel />);
    expect(screen.getByTestId('memory-signed-out')).toHaveTextContent(/Sign in/);
    expect(calls).toEqual([]);
  });

  it('consent off by default: shows nothing remembered and does not list memory', async () => {
    consent = 'not_set';
    render(<MemoryPanel />);
    await waitFor(() => expect(screen.getByTestId('memory-consent-toggle')).not.toBeDisabled());
    expect(screen.getByTestId('memory-consent-toggle')).not.toBeChecked();
    expect(screen.getByText(/Girl AI remembers nothing/)).toBeInTheDocument();
    expect(calls).not.toContain('GET /api/memory');
  });

  it('a suggestion is only listed as approved after Approve; edit and delete work', async () => {
    render(<MemoryPanel />);
    await screen.findByTestId('no-items');
    await userEvent.type(screen.getByLabelText('Suggest something for Girl AI to remember'), 'I walk home at 6pm');
    await userEvent.click(screen.getByRole('button', { name: 'Add suggestion' }));
    const proposal = await screen.findByTestId('memory-proposal');
    expect(screen.getByTestId('no-items')).toBeInTheDocument();
    await userEvent.click(within(proposal).getByRole('button', { name: 'Approve' }));
    const item = await screen.findByTestId('memory-item');
    expect(item).toHaveTextContent('I walk home at 6pm');
    expect(screen.queryByTestId('memory-proposal')).toBeNull();

    await userEvent.click(within(item).getByRole('button', { name: 'Edit' }));
    const box = screen.getByLabelText(/Edit what Girl AI remembers/);
    await userEvent.clear(box);
    await userEvent.type(box, 'I walk home at 7pm');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByTestId('memory-item')).toHaveTextContent('7pm'));

    await userEvent.click(within(screen.getByTestId('memory-item')).getByRole('button', { name: 'Delete' }));
    await screen.findByTestId('no-items');
    expect(rows).toEqual([]);
  });

  it('reject discards a suggestion', async () => {
    rows.push({ id: 'p1', category: 'other', text: 'x', sensitive: false, status: 'proposed', approvedAt: null, createdAt: '' });
    render(<MemoryPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    await screen.findByTestId('no-proposals');
    expect(rows).toEqual([]);
  });

  it('sensitive suggestions need an explicit confirmation before approval', async () => {
    rows.push({ id: 'p1', category: 'health', text: 'I take iron pills', sensitive: true, status: 'proposed', approvedAt: null, createdAt: '' });
    render(<MemoryPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(/sensitive/i);
    expect(rows[0]!.status).toBe('proposed');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, approve' }));
    await screen.findByTestId('memory-item');
    expect(calls).toContain('POST /api/memory/p1/approve');
    expect(rows[0]!.status).toBe('approved');
  });

  it('turning consent off hides memory at once; delete-all erases everything after confirmation', async () => {
    rows.push({ id: 'a1', category: 'other', text: 'likes tea', sensitive: false, status: 'approved', approvedAt: '', createdAt: '' });
    render(<MemoryPanel />);
    await screen.findByTestId('memory-item');
    await userEvent.click(screen.getByTestId('memory-consent-toggle'));
    await waitFor(() => expect(screen.queryByTestId('memory-item')).toBeNull());
    expect(screen.getByText(/no longer uses or shows/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('memory-delete-all'));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete all' }));
    await screen.findByText(/was deleted/);
    expect(rows).toEqual([]);
  });
});
