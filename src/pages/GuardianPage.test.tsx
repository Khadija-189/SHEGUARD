import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const svc = vi.hoisted(() => ({
  fetchInvite: vi.fn(),
  detectPushSupport: vi.fn(),
  enableGuardianAlerts: vi.fn(),
  disableGuardianAlerts: vi.fn(),
  showTestAlert: vi.fn(),
  storedUnsubscribe: vi.fn(),
}));
vi.mock('../services/guardianService', () => svc);

import GuardianPage from './GuardianPage';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/guardian/tok-0123456789abcdef']}>
      <Routes>
        <Route path="/guardian/:token" element={<GuardianPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  svc.fetchInvite.mockResolvedValue({ valid: true, ownerName: 'Aisha' });
  svc.detectPushSupport.mockReturnValue('ready');
  svc.storedUnsubscribe.mockReturnValue(null);
  svc.showTestAlert.mockResolvedValue(true);
});

describe('GuardianPage', () => {
  it('explains what the guardian receives and offers to turn alerts on', async () => {
    svc.enableGuardianAlerts.mockResolvedValue({ ok: true });
    renderPage();
    expect(await screen.findByRole('heading', { name: /Aisha trusts you/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Turn on SOS alerts' }));
    expect(svc.enableGuardianAlerts).toHaveBeenCalledWith('tok-0123456789abcdef', '');
    expect(await screen.findByText(/SOS alerts are on for this phone/)).toBeTruthy();
  });

  it('shows a clear message for an invalid or used invite', async () => {
    svc.fetchInvite.mockResolvedValue({ valid: false, reason: 'used' });
    renderPage();
    expect(await screen.findByText(/already used/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Turn on SOS alerts' })).toBeNull();
  });

  it('handles denied permission', async () => {
    svc.enableGuardianAlerts.mockResolvedValue({ ok: false, code: 'denied' });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Turn on SOS alerts' }));
    expect(await screen.findByText(/Notifications are blocked/)).toBeTruthy();
  });

  it('explains Add to Home Screen on iPhone', async () => {
    svc.detectPushSupport.mockReturnValue('ios_install');
    renderPage();
    expect(await screen.findByText(/Add to Home Screen/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Turn on SOS alerts' })).toBeNull();
  });

  it('tells the guardian when the browser is unsupported', async () => {
    svc.detectPushSupport.mockReturnValue('unsupported');
    renderPage();
    expect(await screen.findByText(/cannot receive alerts/)).toBeTruthy();
  });

  it('self-test only shows a local notification', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Send a test alert' }));
    await waitFor(() => expect(svc.showTestAlert).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Nothing was sent to anyone/)).toBeTruthy();
    expect(svc.enableGuardianAlerts).not.toHaveBeenCalled();
  });
});
