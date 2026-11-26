import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

const ROUTES: Array<[string, string]> = [
  ['/', 'SHEGUARD'],
  ['/dashboard', 'Dashboard'],
  ['/sos', 'Emergency SOS'],
  ['/girl-ai', 'Girl AI — Your Personal Support Companion'],
  ['/journey', 'Journey Planner'],
  ['/emergency-services', 'Emergency Services'],
  ['/contacts', 'Trusted Contacts'],
  ['/safety-center', 'Offline Safety Center'],
  ['/safe-places', 'Safe Places'],
  ['/incident-documentation', 'Incident Documentation'],
  ['/history', 'Safety History'],
  ['/settings', 'Profile & Settings'],
  ['/pricing', 'Pricing & Plans'],
  ['/about', 'About SHEGUARD'],
];

describe('routing', () => {
  it.each(ROUTES)('renders %s with heading %s inside the layout', (path, heading) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('renders a not-found page for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/nope']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
