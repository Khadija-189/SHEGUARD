import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from './LandingPage';
import AboutPage from './AboutPage';

const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('LandingPage', () => {
  it('shows the tagline and CTAs to dashboard and pricing', () => {
    wrap(<LandingPage />);
    expect(screen.getByTestId('landing-tagline')).toHaveTextContent('Your Safety, Your Power.');
    expect(screen.getAllByRole('link', { name: 'Open dashboard' })[0]).toHaveAttribute('href', '/dashboard');
    expect(screen.getAllByRole('link', { name: 'View plans' })[0]).toHaveAttribute('href', '/pricing');
  });
});

describe('LandingPage honesty badges', () => {
  it('shows status badges and a legend', () => {
    wrap(<LandingPage />);
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Awaiting configuration').length).toBeGreaterThan(0);
  });
});

describe('AboutPage', () => {
  it('lists limitations, roadmap and the non-replacement disclaimer', () => {
    wrap(<AboutPage />);
    expect(screen.getByRole('heading', { name: 'Honest limitations' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Future native roadmap' })).toBeInTheDocument();
    expect(screen.getByText(/does not replace emergency services, the police/)).toBeInTheDocument();
    expect(screen.getByText(/only inside the SHEGUARD app/i, { selector: 'li' })).toBeInTheDocument();
  });
});
