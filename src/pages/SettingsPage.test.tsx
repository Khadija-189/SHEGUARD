import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import SettingsPage from './SettingsPage';
import { getAllRecords, putRecord } from '../store/db';
import { getSettings } from '../store/localStorage';

const renderPage = () => render(<MemoryRouter><SettingsPage /></MemoryRouter>);

describe('SettingsPage', () => {
  beforeEach(() => window.localStorage.clear());

  it('persists valid countdown and rejects out-of-range values', () => {
    renderPage();
    const input = screen.getByTestId('settings-sos-countdown');
    fireEvent.change(input, { target: { value: '12' } });
    expect(getSettings().sosCountdownSeconds).toBe(12);
    fireEvent.change(input, { target: { value: '31' } });
    expect(screen.getByTestId('settings-sos-countdown-error')).toBeTruthy();
    expect(getSettings().sosCountdownSeconds).toBe(12);
  });

  it('toggles test mode and shows honest storage limits', () => {
    renderPage();
    fireEvent.click(screen.getByTestId('settings-test-mode'));
    expect(getSettings().testModeEnabled).toBe(true);
    expect(screen.getByTestId('settings-storage-limits').textContent).toMatch(/not encrypted/i);
  });

  it('clear all data requires confirmation, then wipes stores, sheguard.* keys and seeded flag', async () => {
    await putRecord('contacts', { id: 'c1', name: 'A', phone: '+923001234567' } as never);
    window.localStorage.setItem('sheguard.servicesSeeded', 'true');
    window.localStorage.setItem('sheguard.settings', '{}');
    window.localStorage.setItem('other.key', 'keep');
    renderPage();
    fireEvent.click(screen.getByTestId('settings-clear-all'));
    expect((await getAllRecords('contacts')).length).toBe(1);
    fireEvent.click(screen.getByText('Delete everything'));
    await screen.findByTestId('settings-clear-done');
    await waitFor(async () => expect((await getAllRecords('contacts')).length).toBe(0));
    expect(window.localStorage.getItem('sheguard.servicesSeeded')).toBeNull();
    expect(window.localStorage.getItem('sheguard.settings')).toBeNull();
    expect(window.localStorage.getItem('other.key')).toBe('keep');
  });
});
