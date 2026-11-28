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
  it('shows three plans with honest disabled CTAs', async () => {
    await renderPricing();
    for (const id of ['free', 'premium', 'organization']) {
      const plan = screen.getByTestId(`plan-${id}`);
      const btn = within(plan).getByRole('button');
      expect(btn).toBeDisabled();
    }
    expect(within(screen.getByTestId('plan-free')).getByRole('button').textContent).toMatch(/free to try/i);
    expect(within(screen.getByTestId('plan-premium')).getByRole('button').textContent).toMatch(/coming soon/i);
  });

  it('labels unreleased capabilities and claims no subscription or payment', async () => {
    await renderPricing();
    expect(within(screen.getByTestId('plan-premium')).getAllByText('Coming Soon').length).toBeGreaterThan(0);
    expect(within(screen.getByTestId('plan-organization')).getAllByText('Coming Soon').length).toBeGreaterThan(0);
    expect(document.querySelector('input')).toBeNull();
    expect(screen.queryByText(/active subscription|subscribed|current plan/i)).toBeNull();
  });
  it('labels Premium and Organization billing as planned, with no checkout', async () => {
    await renderPricing();
    for (const id of ['premium', 'organization']) {
      expect(screen.getByTestId(`billing-${id}`).textContent).toBe('Planned – not implemented');
    }
    expect(screen.queryByTestId('billing-free')).toBeNull();
    expect(screen.queryByText(/checkout|pay now|card number/i)).toBeNull();
  });
});
