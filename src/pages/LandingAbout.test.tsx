import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from './LandingPage';
import AboutPage from './AboutPage';

const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('LandingPage', () => {
  it('shows the tagline and CTAs to dashboard and pricing', () => {
    wrap(<LandingPage />);
    expect(screen.getByTestId('landing-tagline')).toHaveTextContent('Your Safety, Your Power.');
    expect(screen.getAllByRole('link', { name: 'Open app' })[0]).toHaveAttribute('href', '/dashboard');
    expect(screen.getAllByRole('link', { name: 'See plans' })[0]).toHaveAttribute('href', '/pricing');
  });
});

describe('LandingPage product copy', () => {
  it('shows no developer status badges and states the privacy points precisely', () => {
    wrap(<LandingPage />);
    expect(screen.queryByText(/Awaiting configuration|Requires native app|MVP/)).toBeNull();
    expect(screen.queryByTestId('status-completed')).toBeNull();
    expect(screen.getByText(/stays on your device unless you create an account/i)).toBeInTheDocument();
  });
});
describe('AboutPage', () => {
  it('lists limitations, roadmap and the non-replacement disclaimer', () => {
    wrap(<AboutPage />);
    expect(screen.getByRole('heading', { name: 'Good to know' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Coming to the mobile app' })).toBeInTheDocument();
    expect(screen.getByText(/does not replace emergency services, the police/)).toBeInTheDocument();
    expect(screen.getByText(/only inside the SHEGUARD app/i, { selector: 'li' })).toBeInTheDocument();
  });
});
