import { expect, test, type Page } from '@playwright/test';
import { signUp, uniqueEmail } from './helpers';

// Every way a Pakistani number is typed ends up as +923001234567 on the phone and in the account.
const BATCHES = [
  ['03001234567', '0300-1234567', '0300 1234567', '+923001234567', '+92 300 1234567'],
  ['923001234567', '۰۳۰۰۱۲۳۴۵۶۷', '٠٣٠٠١٢٣٤٥٦٧', '+۹۲ ۳۰۰ ۱۲۳۴۵۶۷', '00923001234567'],
];

async function addContact(page: Page, name: string, phone: string) {
  await page.getByLabel('Name').first().fill(name);
  await page.getByTestId('contact-phone').fill(phone);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

for (const [i, formats] of BATCHES.entries()) {
  test(`signed in: each phone format is saved as +92 E.164, shown, synced and survives reload (batch ${i + 1})`, async ({ page }) => {
    await signUp(page, uniqueEmail());
    await page.goto('/contacts');
    for (const [n, phone] of formats.entries()) {
      await addContact(page, `Friend ${n + 1}`, phone);
      await expect(page.getByTestId('contact-save-note')).toContainText(`Friend ${n + 1}`);
      await expect(page.getByTestId('contact-save-note')).toContainText('Saved to your account', { timeout: 20_000 });
    }
    await expect
      .poll(async () => {
        const res = await page.request.get('/api/contacts');
        const body = (await res.json()) as { contacts: { phone: string }[] };
        return body.contacts.map((c) => c.phone);
      })
      .toEqual(formats.map(() => '+923001234567'));
    await page.reload();
    await expect(page.getByText('+923001234567')).toHaveCount(formats.length);
  });
}

test('an invalid number shows an inline error and saves nothing', async ({ page }) => {
  await signUp(page, uniqueEmail());
  await page.goto('/contacts');
  await addContact(page, 'Bad', '0300-ABC');
  await expect(page.getByRole('alert').filter({ hasText: 'does not look right' })).toBeVisible();
  await expect(page.getByTestId('contact-save-note')).toHaveCount(0);
  const res = await page.request.get('/api/contacts');
  expect(((await res.json()) as { contacts: unknown[] }).contacts).toHaveLength(0);
});

test('signed out: the number is saved on the device, normalised, and the note says so', async ({ page }) => {
  await page.goto('/contacts');
  await addContact(page, 'Local', '0300 1234567');
  await expect(page.getByTestId('contact-save-note')).toContainText('Saved on this device');
  await page.reload();
  await expect(page.getByText('+923001234567')).toBeVisible();
});

test('editing a contact keeps the new number in every format', async ({ page }) => {
  await signUp(page, uniqueEmail());
  await page.goto('/contacts');
  await addContact(page, 'Edit me', '03001234567');
  await expect(page.getByTestId('contact-save-note')).toContainText('Saved to your account', { timeout: 20_000 });
  await page.getByRole('button', { name: /^Edit/ }).first().click();
  await page.getByTestId('contact-phone').fill('۰۳۲۱۱۲۳۴۵۶۷');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(async () => {
      const res = await page.request.get('/api/contacts');
      return ((await res.json()) as { contacts: { phone: string }[] }).contacts.map((c) => c.phone);
    })
    .toEqual(['+923211234567']);
});

test('settings: alert phone accepts Urdu digits, shows an inline error for a bad number', async ({ page }) => {
  await signUp(page, uniqueEmail());
  await page.goto('/settings');
  await page.getByTestId('settings-phone').fill('12ab');
  await page.getByTestId('settings-profile-save').click();
  await expect(page.getByText('This number does not look right')).toBeVisible();
  await page.getByTestId('settings-phone').fill('۰۳۰۰۱۲۳۴۵۶۷');
  await page.getByTestId('settings-profile-save').click();
  await expect(page.getByTestId('settings-profile-saved')).toContainText('+923001234567');
  const res = await page.request.get('/api/users/profile');
  expect(((await res.json()) as { phone: string }).phone).toBe('+923001234567');
});
