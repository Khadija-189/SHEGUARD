import 'fake-indexeddb/auto';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DataTransferPanel from './DataTransferPanel';
import { AuthProvider } from '../../store/AuthContext';
import { clearAllStores, getAllRecords } from '../../store/db';

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
let handler: Handler;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const signedOut: Handler = () => json(401, { error: 'unauthenticated' });
const signedIn: Handler = (url) =>
  url.includes('/api/auth/me') ? json(200, { user: { id: 'u', email: 'a@b.co', role: 'user', emailVerified: true } }) : json(404, {});

const FILE = {
  format: 'sheguard-export', formatVersion: 1, source: 'server', exportedAt: '2025-01-01T00:00:00Z',
  trustedContacts: [{ id: 'x', name: 'Amina', phone: '+15550124' }],
};

function renderPanel() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataTransferPanel />
      </AuthProvider>
    </MemoryRouter>,
  );
}
const upload = async (content: string) => {
  const input = await screen.findByTestId('import-file');
  await userEvent.upload(input, new File([content], 'export.json', { type: 'application/json' }));
};

describe('DataTransferPanel', () => {
  beforeEach(async () => {
    await clearAllStores();
    document.cookie = 'sg_csrf=tok';
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => Promise.resolve(handler(String(url), init))));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('rejects a foreign file with an honest message', async () => {
    handler = signedOut;
    renderPanel();
    await upload('{"hello":"world"}');
    expect(await screen.findByText(/not a SHEGUARD export/)).toBeInTheDocument();
    expect(screen.queryByTestId('import-start')).toBeNull();
  });

  it('previews counts and imports into the device when signed out, only after confirmation', async () => {
    handler = signedOut;
    renderPanel();
    await upload(JSON.stringify(FILE));
    expect(await screen.findByTestId('import-preview')).toHaveTextContent('Trusted contacts: 1');
    expect(await getAllRecords('contacts')).toHaveLength(0);
    await userEvent.click(screen.getByTestId('import-start'));
    expect(await getAllRecords('contacts')).toHaveLength(0);
    await userEvent.click(await screen.findByTestId('import-confirm'));
    expect(await screen.findByText(/Imported on this device/)).toBeInTheDocument();
    expect(await getAllRecords('contacts')).toHaveLength(1);
  });

  it('posts to the account when signed in and reports a non-empty account honestly', async () => {
    handler = (url, init) => {
      if (url.includes('/api/users/import')) {
        expect(init?.method).toBe('POST');
        return json(409, { error: 'account_not_empty' });
      }
      return signedIn(url, init);
    };
    renderPanel();
    await waitFor(() => expect(screen.getByText(/empty account/)).toBeInTheDocument());
    await upload(JSON.stringify(FILE));
    await userEvent.click(await screen.findByTestId('import-start'));
    await userEvent.click(await screen.findByTestId('import-confirm'));
    expect(await screen.findByText(/already has data/)).toBeInTheDocument();
    expect(await getAllRecords('contacts')).toHaveLength(0);
  });

  it('explains that a device file cannot be imported into an account', async () => {
    handler = signedIn;
    renderPanel();
    await waitFor(() => expect(screen.getByText(/empty account/)).toBeInTheDocument());
    await upload(JSON.stringify({ ...FILE, source: 'local', trustedContacts: [], local: { contacts: [] } }));
    expect(await screen.findByText(/cannot be imported into an account here/)).toBeInTheDocument();
    expect(screen.queryByTestId('import-start')).toBeNull();
  });
});
