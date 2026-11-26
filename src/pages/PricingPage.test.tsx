import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from '../App';

function renderPricing() {
  return render(
    <MemoryRouter initialEntries={['/pricing']}>
      <App />
    </MemoryRouter>,
  );
}

describe('PricingPage', () => {
  it('shows three plans with honest disabled CTAs', () => {
    renderPricing();
    for (const id of ['free', 'premium', 'organization']) {
      const plan = screen.getByTestId(`plan-${id}`);
      const btn = within(plan).getByRole('button');
      expect(btn).toBeDisabled();
    }
    expect(within(screen.getByTestId('plan-free')).getByRole('button').textContent).toMatch(/free to try/i);
    expect(within(screen.getByTestId('plan-premium')).getByRole('button').textContent).toMatch(/coming soon/i);
  });

  it('labels unreleased capabilities and claims no subscription or payment', () => {
    renderPricing();
    expect(within(screen.getByTestId('plan-premium')).getAllByText('Coming Soon').length).toBeGreaterThan(0);
    expect(within(screen.getByTestId('plan-organization')).getAllByText('Coming Soon').length).toBeGreaterThan(0);
    expect(document.querySelector('input')).toBeNull();
    expect(screen.queryByText(/active subscription|subscribed|current plan/i)).toBeNull();
  });
});
