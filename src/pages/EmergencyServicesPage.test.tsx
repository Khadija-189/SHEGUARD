import 'fake-indexeddb/auto';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import EmergencyServicesPage from './EmergencyServicesPage';
import ServiceEntryCard from '../components/services/ServiceEntryCard';
import { clearStore } from '../store/db';
import type { ServiceEntry } from '../types';

const base: ServiceEntry = {
  id: 'x',
  category: 'police',
  name: 'Test Line',
  number: '1 5',
  description: 'd',
  region: 'R',
  verificationStatus: 'unverified',
  lastVerifiedAt: null,
};

describe('ServiceEntryCard', () => {
  it('unverified: label, copy button, no tel link', () => {
    render(<ServiceEntryCard entry={base} />);
    expect(screen.getByText('Unverified – confirm before relying on this number')).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy number/i })).toBeTruthy();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it('verified: tel link and date, no unverified label', () => {
    render(<ServiceEntryCard entry={{ ...base, verificationStatus: 'verified', lastVerifiedAt: '2025-01-01' }} />);
    expect(document.querySelector('a[href="tel:15"]')).not.toBeNull();
    expect(screen.queryByText(/Unverified/)).toBeNull();
    expect(screen.getByText(/2025-01-01/)).toBeTruthy();
  });

  it('shows map and website links only when present', () => {
    render(<ServiceEntryCard entry={{ ...base, mapLink: 'https://m.example', website: 'javascript:x' }} />);
    expect(screen.getByRole('link', { name: /open map/i })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /website/i })).toBeNull();
  });
});

describe('EmergencyServicesPage', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearStore('serviceEntries');
  });

  it('renders seeded entries with no tel links and shows the dialer notice', async () => {
    render(
      <MemoryRouter>
        <EmergencyServicesPage />
      </MemoryRouter>,
    );
    const entries = await screen.findAllByTestId('service-entry', undefined, { timeout: 5000 });
    expect(entries.length).toBeGreaterThan(0);
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    expect(await screen.findByText(/not proof that a call was placed/i)).toBeTruthy();
    expect(await screen.findByLabelText('Region')).toBeTruthy();
  });
});
