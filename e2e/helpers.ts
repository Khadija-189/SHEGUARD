import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'e2e-password-1234';

export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function signUp(page: Page, email: string, password = PASSWORD): Promise<void> {
  // Sign-up is limited to 3/hour per client IP and the suite signs up 4 times; give each sign-up its own
  // client address (the rate limiter keys on x-forwarded-for) so later specs are not throttled.
  const octet = () => Math.floor(Math.random() * 254) + 1;
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` });
  await page.goto('/signup');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByTestId('account-menu')).toBeVisible({ timeout: 20_000 });
}
