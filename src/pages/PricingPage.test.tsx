import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from '../App';

async function renderPricing() {
  const result = render(
    <MemoryRouter initialEntries={['/pricing']}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
  return result;
}

describe('PricingPage', () => {
  it('presents Free as available and Premium/Organization as coming soon with honest actions', async () => {
    await renderPricing();
    const free = screen.getByTestId('plan-free');
    expect(within(free).getByRole('link', { name: /get started free/i })).toHaveAttribute('href', '/signup');
    expect(within(screen.getByTestId('plan-premium')).getByRole('link', { name: /join the waitlist/i })).toHaveAttribute('href', '/contact?topic=premium');
    expect(within(screen.getByTestId('plan-organization')).getByRole('link', { name: /contact us/i })).toHaveAttribute('href', '/contact?topic=organization');
  });
  it('shows one Coming soon label per unreleased plan and claims no subscription or payment', async () => {
    await renderPricing();
    for (const id of ['premium', 'organization']) {
      expect(screen.getByTestId(`billing-${id}`).textContent).toBe('Coming soon');
    }
    expect(screen.queryByTestId('billing-free')).toBeNull();
    expect(document.querySelector('input')).toBeNull();
    expect(screen.queryByText(/MVP|Planned – not implemented|active subscription|subscribed|checkout|pay now|card number/i)).toBeNull();
  });
});
