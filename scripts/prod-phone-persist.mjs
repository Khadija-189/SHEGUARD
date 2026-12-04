// Production check: contacts in several formats survive a reload and exist server-side; the Settings alert phone persists.
// Run by hand: node scripts/prod-phone-persist.mjs [baseUrl]. Uses a throw-away @example.com account and deletes it.
import { chromium, devices } from '@playwright/test';
const BASE = process.argv[2] ?? 'https://sheguard-phi.vercel.app';
const EMAIL = `phonepersist-${Date.now()}@example.com`;
const PASSWORD = `pw-${Math.random().toString(36).slice(2)}-Aa1!`;
const FORMATS = [['A', '0300-1234567'], ['B', '+92 321 7654321'], ['C', '923451112223'], ['D', '٠٣٣٣٩٨٧٦٥٤٣']];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ ...devices['Pixel 7'], baseURL: BASE });
const page = await ctx.newPage();
const server = (path) => page.evaluate(async (p) => (await (await fetch(p)).json()), path);
try {
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Persist Test');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByTestId('account-menu').waitFor({ timeout: 30000 });
  await page.goto('/contacts');
  for (const [n, phone] of FORMATS) {
    await page.getByLabel('Name').first().fill(`Friend ${n}`);
    await page.getByLabel('Phone number').fill(phone);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByTestId('contact-save-note').waitFor({ timeout: 15000 });
    await sleep(3000);
    console.log('note:', (await page.getByTestId('contact-save-note').innerText()).replace(/\s+/g, ' '));
  }
  await page.reload();
  await sleep(3000);
  const shown = await page.locator('main').innerText();
  const srv = (await server('/api/contacts')).contacts.map((c) => c.phone).sort();
  console.log('after reload, page shows +92 numbers:', ['+923001234567', '+923217654321', '+923451112223', '+923339876543'].map((p) => shown.includes(p) || shown.replace(/\s/g, '').includes(p)));
  console.log('server contacts:', JSON.stringify(srv));
  await page.goto('/settings');
  await page.getByTestId('settings-phone').fill('0311 2223334');
  await page.getByTestId('settings-profile-save').click();
  await page.getByTestId('settings-profile-saved').waitFor({ timeout: 15000 });
  console.log('settings note:', await page.getByTestId('settings-profile-saved').innerText());
  await page.reload();
  await sleep(2500);
  console.log('settings after reload:', await page.getByTestId('settings-phone').inputValue());
  console.log('server profile phone:', JSON.stringify((await server('/api/auth/me')).user?.phone ?? (await server('/api/users/profile'))));
} finally {
  await page
    .evaluate(async ({ password }) => {
      const csrf = (await (await fetch('/api/auth/csrf', { credentials: 'include' })).json()).csrfToken;
      await fetch('/api/users/delete', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ password }) });
    }, { password: PASSWORD })
    .catch(() => undefined);
  await browser.close();
}
