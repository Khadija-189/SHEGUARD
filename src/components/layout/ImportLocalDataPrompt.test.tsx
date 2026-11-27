import 'fake-indexeddb/auto';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllStores } from '../../store/db';
import { createContact } from '../../services/contactsService';
import { beginAccountSession, getImportDecision, resetImportStateForTests } from '../../services/importLocalService';
import { listQueue, resetSyncStateForTests } from '../../services/syncService';
import ImportLocalDataPrompt from './ImportLocalDataPrompt';
import LocalOnlyLabel from './LocalOnlyLabel';

const auth = vi.hoisted(() => ({ value: { status: 'signedIn', user: { id: 'u1', email: 'a@b.c' } } as { status: string; user: unknown } }));
vi.mock('../../store/AuthContext', () => ({ useAuth: () => auth.value }));

describe('ImportLocalDataPrompt', () => {
  beforeEach(async () => {
    await clearAllStores();
    window.localStorage.clear();
    resetSyncStateForTests();
    resetImportStateForTests();
    auth.value = { status: 'signedIn', user: { id: 'u1', email: 'a@b.c' } };
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  });

  it('does not show without local data', async () => {
    await beginAccountSession('u1');
    render(<ImportLocalDataPrompt />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not show when signed out', async () => {
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    auth.value = { status: 'signedOut', user: null };
    render(<ImportLocalDataPrompt />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows counts, and Not now neither imports nor stays open', async () => {
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    await beginAccountSession('u1');
    const before = (await listQueue()).length;
    render(<ImportLocalDataPrompt />);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByTestId('import-counts').textContent).toContain('Trusted contacts: 1');
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await listQueue()).length).toBe(before);
    expect(getImportDecision('u1')).toBe('not_now');
  });

  it('does not show again after "Keep local only"', async () => {
    await createContact({ name: 'Ayesha', phone: '+923001234567' });
    await beginAccountSession('u1');
    const { unmount } = render(<ImportLocalDataPrompt />);
    await userEvent.click(await screen.findByRole('button', { name: 'Keep local only' }));
    unmount();
    render(<ImportLocalDataPrompt />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('LocalOnlyLabel', () => {
  const text = 'Local-only mode – data stays on this device';
  const show = () => render(<MemoryRouter><LocalOnlyLabel /></MemoryRouter>);

  it.each(['signedOut', 'unavailable'])('is visible when %s', (status) => {
    auth.value = { status, user: null };
    show();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/settings');
  });

  it('is hidden when signed in', () => {
    auth.value = { status: 'signedIn', user: { id: 'u1' } };
    show();
    expect(screen.queryByText(text)).toBeNull();
  });
});
