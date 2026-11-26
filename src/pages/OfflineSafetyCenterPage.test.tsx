import 'fake-indexeddb/auto';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import OfflineSafetyCenterPage from './OfflineSafetyCenterPage';
import { clearAllStores } from '../store/db';
import { createContact } from '../services/contactsService';

describe('OfflineSafetyCenterPage', () => {
  beforeEach(async () => {
    await clearAllStores();
    window.localStorage.clear();
  });

  it('renders all sections, contacts, notice and persists checklist and download date', async () => {
    await createContact({ name: 'Amina', phone: '+923001234567' });
    render(
      <MemoryRouter>
        <OfflineSafetyCenterPage />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('offline-instructions')).toBeTruthy();
    expect(screen.getByTestId('offline-tips')).toBeTruthy();
    expect(screen.getByTestId('no-guaranteed-delivery-notice')).toBeTruthy();
    expect(screen.getByTestId('sync-status-panel')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Amina')).toBeTruthy());

    const box = screen.getAllByRole('checkbox')[0] as HTMLInputElement;
    fireEvent.click(box);
    expect(JSON.parse(window.localStorage.getItem('sheguard.offlineChecklist')!)).toMatchObject({ contacts: true });

    fireEvent.click(screen.getByRole('button', { name: /download resources for offline use/i }));
    await waitFor(() => expect(screen.getByTestId('offline-download-date').textContent).toMatch(/Downloaded on/));
  });
});
