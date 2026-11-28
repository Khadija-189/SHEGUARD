import { expect, test } from '@playwright/test';

test('safety center shows emergency instructions after going offline and reloading', async ({ page, context }) => {
  await page.goto('/safety-center');
  await expect(page.getByTestId('offline-instructions')).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Wait until the service worker controls the page (it claims clients after activation).
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 30_000 }).toBe(true);
  await page.reload();
  await expect(page.getByTestId('offline-instructions')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('offline-instructions')).toBeVisible();
  await expect(page.getByTestId('offline-instructions').locator('li')).toHaveCount(4);
});
