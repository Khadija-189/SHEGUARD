import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import type { AuthStatus } from '../../store/AuthContext';

let authStatus: AuthStatus = 'signedIn';
vi.mock('../../store/AuthContext', () => ({ useAuth: () => ({ status: authStatus, user: null }) }));
const { default: ConversationHistoryPanel } = await import('./ConversationHistoryPanel');

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let consent: 'granted' | 'not_set' | 'revoked';
let convs: Array<{ id: string; title: string; createdAt: string }>;
const calls: string[] = [];

beforeEach(() => {
  authStatus = 'signedIn';
  consent = 'not_set';
  convs = [
    { id: 'c1', title: 'Walking home', createdAt: '2026-01-01T10:00:00Z' },
    { id: 'c2', title: 'Exam stress', createdAt: '2026-01-02T10:00:00Z' },
  ];
  calls.length = 0;
  document.cookie = 'sg_csrf=tok';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url === '/api/users/consents' && method === 'GET') {
        return json(200, { consents: [{ purpose: 'conversation_history', state: consent, policyVersion: null, updatedAt: null }] });
      }
      if (url === '/api/users/consents') {
        consent = body.state;
        return json(200, { consent: {} });
      }
      if (url === '/api/conversations' && method === 'GET') return json(200, { conversations: convs });
      if (url === '/api/conversations' && method === 'DELETE') {
        const n = convs.length;
        convs = [];
        return json(200, { deleted: n });
      }
      const m = /^\/api\/conversations\/([^/?]+)(\/messages)?/.exec(url);
      const c = m ? convs.find((x) => x.id === m[1]) : undefined;
      if (!c) return json(404, { error: 'not_found' });
      if (m![2]) {
        return json(200, {
          messages: [{ id: 'm1', role: 'user', content: `hello from ${c.title}`, source: 'proxy', createdAt: c.createdAt }],
          total: 1,
          nextOffset: null,
        });
      }
      if (method === 'PATCH') {
        c.title = body.title;
        return json(200, { conversation: c });
      }
      if (method === 'DELETE') {
        convs = convs.filter((x) => x !== c);
        return new Response(null, { status: 204 });
      }
      return json(404, {});
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function Harness({
  onOpen = () => undefined,
  onClosed = () => undefined,
}: {
  onOpen?: (id: string, messages: unknown[]) => void;
  onClosed?: (id: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  return (
    <>
      <span data-testid="enabled">{String(enabled)}</span>
      <ConversationHistoryPanel enabled={enabled} onEnabledChange={setEnabled} activeId="c1" refreshKey={0} onOpen={onOpen} onClosed={onClosed} />
    </>
  );
}

describe('ConversationHistoryPanel', () => {
  it('signed out: explains history needs an account and calls no API', () => {
    authStatus = 'signedOut';
    render(<Harness />);
    expect(screen.getByTestId('history-signed-out')).toHaveTextContent(/Sign in/);
    expect(calls).toEqual([]);
  });

  it('saving is off by default and the toggle records the conversation_history consent', async () => {
    render(<Harness />);
    const toggle = screen.getByTestId('history-consent-toggle');
    await waitFor(() => expect(toggle).not.toBeDisabled());
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await waitFor(() => expect(screen.getByTestId('enabled')).toHaveTextContent('true'));
    expect(consent).toBe('granted');
  });

  it('lists, opens, renames and deletes past conversations', async () => {
    const onOpen = vi.fn();
    const onClosed = vi.fn();
    render(<Harness onOpen={onOpen} onClosed={onClosed} />);
    const items = await screen.findAllByTestId('history-item');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Walking home (open)');

    await userEvent.click(within(items[1]!).getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith('c2', [expect.objectContaining({ content: 'hello from Exam stress' })]));

    await userEvent.click(within(items[1]!).getByRole('button', { name: 'Rename' }));
    const name = screen.getByLabelText('Conversation name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Exams');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await screen.findByText('Exams');

    await userEvent.click(within(screen.getAllByTestId('history-item')[0]!).getByRole('button', { name: 'Delete' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getAllByTestId('history-item')).toHaveLength(1));
    expect(onClosed).toHaveBeenCalledWith('c1');
  });

  it('delete all asks for confirmation first', async () => {
    const onClosed = vi.fn();
    render(<Harness onClosed={onClosed} />);
    await screen.findAllByTestId('history-item');
    await userEvent.click(screen.getByTestId('history-delete-all'));
    expect(convs).toHaveLength(2);
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete all' }));
    await screen.findByTestId('history-empty');
    expect(convs).toEqual([]);
    expect(onClosed).toHaveBeenCalledWith('all');
  });
});
