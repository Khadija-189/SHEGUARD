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
  ['/features', 'Features'],
  ['/how-it-works', 'How it works'],
  ['/safety', 'Safety'],
  ['/privacy-and-security', 'Privacy & security'],
  ['/contact', 'Contact'],
  ['/faq', 'FAQ'],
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

  it('public pages use the public layout with auth links and no floating SOS', () => {
    render(
      <MemoryRouter initialEntries={['/features']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup');
    expect(screen.getByText(/Accounts are optional/)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getAllByTestId('status-awaiting').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('status-native').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('status-completed').length).toBeGreaterThan(0);
  });

  it('contact page offers mailto and does not render a fake form', () => {
    render(
      <MemoryRouter initialEntries={['/contact']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /@/ }).getAttribute('href')).toMatch(/^mailto:/);
    expect(document.querySelector('form')).toBeNull();
    expect(screen.getByText(/awaiting backend configuration/i)).toBeInTheDocument();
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
