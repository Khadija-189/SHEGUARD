import { expect, test } from '@playwright/test';
import { signUp, uniqueEmail } from './helpers';

test('SOS Test_Mode (one tap) records a test event and makes no notify, sms:/tel: or third-party request', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const navigations: string[] = [];
  page.on('framenavigated', (f) => navigations.push(f.url()));

  await signUp(page, uniqueEmail());
  await page.goto('/settings');
  await page.getByTestId('settings-test-mode').check();

  await page.goto('/sos');
  await expect(page.getByText('TEST MODE', { exact: false })).toBeVisible();
  const sosButton = page.getByRole('button', { name: /^SOS button\./ });
  // One tap, no countdown and no confirmation.
  await sosButton.click();
  await expect(page.getByTestId('sos-remaining')).toHaveCount(0);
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

test('one tap sends a real SOS immediately, shows free emergency calls and I\'m safe cancels it', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 31.5204, longitude: 74.3587, accuracy: 10 });
  await signUp(page, uniqueEmail());
  await page.goto('/sos');
  await expect(page.getByTestId('call-police')).toHaveAttribute('href', 'tel:15');
  await expect(page.getByTestId('call-rescue')).toHaveAttribute('href', 'tel:1122');
  await expect(page.getByText('Emergency calls are free and work without balance')).toBeVisible();
  await page.getByRole('button', { name: /^SOS button\./ }).click();
  await expect(page.getByTestId('sos-sent')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('call-police')).toBeVisible();
  await expect(page.getByTestId('sos-message')).toContainText('https://www.google.com/maps?q=31.5204,74.3587');
  await page.getByTestId('sos-safe').click();
  await expect(page.getByTestId('sos-safe-done')).toBeVisible();
  await expect
    .poll(async () => {
      const res = await page.request.get('/api/sos');
      const body = (await res.json()) as { events?: { mode: string; status: string }[] };
      return body.events?.[0] ? `${body.events[0].mode}/${body.events[0].status}` : 'none';
    })
    .toBe('real/cancelled');
});

test('without internet the SOS is saved and sent automatically when the connection returns', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 31.5204, longitude: 74.3587, accuracy: 10 });
  await signUp(page, uniqueEmail());
  await page.goto('/sos');
  await context.setOffline(true);
  await page.getByRole('button', { name: /^SOS button\./ }).click();
  await expect(page.getByTestId('sos-queued')).toContainText('Saved. It will be sent automatically as soon as you have internet.');
  await expect(page.getByTestId('call-police')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByTestId('sos-sent')).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => {
      const res = await page.request.get('/api/sos');
      const body = (await res.json()) as { events?: unknown[] };
      return body.events?.length ?? 0;
    })
    .toBe(1);
});
