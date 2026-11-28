import { expect, test } from '@playwright/test';
import { signUp, uniqueEmail } from './helpers';

test('SOS Test_Mode records a test event and makes no notify, sms:/tel: or third-party request', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const navigations: string[] = [];
  page.on('framenavigated', (f) => navigations.push(f.url()));

  await signUp(page, uniqueEmail());
  await page.goto('/settings');
  await page.getByTestId('settings-test-mode').check();
  await page.getByTestId('settings-sos-countdown').fill('3');

  await page.goto('/sos');
  await expect(page.getByText('TEST MODE', { exact: false })).toBeVisible();
  const sosButton = page.getByRole('button', { name: /^SOS button\./ });
  await sosButton.click();
  await expect(sosButton).toContainText('Tap again to confirm');
  await sosButton.click();
  await expect(page.getByText('Test record saved on this device', { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('TEST MODE', { exact: false }).first()).toBeVisible();

  // The sync queue pushes the record to the server; poll the real API for it.
  await expect
    .poll(
      async () => {
        const res = await page.request.get('/api/sos');
        const body = (await res.json()) as { events?: { mode: string; deliveryStatus: string }[] };
        return body.events?.[0] ? `${body.events[0].mode}/${body.events[0].deliveryStatus}` : 'none';
      },
      { timeout: 30_000 },
    )
    .toBe('test/not_attempted');

  const base = new URL(page.url()).origin;
  expect(requests.filter((u) => /\/api\/sos\/[^/]+\/notify/.test(u))).toEqual([]);
  const external = requests.filter((u) => {
    if (u.startsWith('data:') || u.startsWith('blob:')) return false;
    return new URL(u).origin !== base;
  });
  expect(external).toEqual([]);
  expect(navigations.filter((u) => /^(sms|tel):/i.test(u))).toEqual([]);
  expect(requests.filter((u) => /^(sms|tel):/i.test(u))).toEqual([]);
});
