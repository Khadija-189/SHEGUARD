// Probe: add a trusted contact in each phone format (signed in or out) and report what is saved locally and on the server.
// Run by hand: node scripts/prod-probe-phone.mjs [baseUrl] [signedIn|signedOut]. Uses a throw-away @example.com account.
import { chromium, devices } from '@playwright/test';

const BASE = process.argv[2] ?? 'https://sheguard-phi.vercel.app';
const MODE = process.argv[3] ?? 'signedIn';
const EMAIL = `phoneprobe-${Date.now()}@example.com`;
const PASSWORD = `pw-${Math.random().toString(36).slice(2)}-Aa1!`;
const FORMATS = ['03001234567', '0300-1234567', '0300 1234567', '+923001234567', '+92 300 1234567', '923001234567', '۰۳۰۰۱۲۳۴۵۶۷', '٠٣٠٠١٢٣٤٥٦٧', '+92 (300) 123-4567', '0092 300 1234567', '+14155550123'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ ...devices['Pixel 7'], baseURL: BASE });
const page = await ctx.newPage();
if (MODE === 'signedIn') {
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Probe Test');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByTestId('account-menu').waitFor({ timeout: 30000 }).catch(async () => { throw new Error('signup failed: ' + (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 300)); });
}
const local = () =>
  page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    const name = dbs[0].name;
    return await new Promise((resolve) => {
      const open = indexedDB.open(name);
      open.onsuccess = () => {
        const db = open.result;
        const out = { contacts: [], queue: [] };
        const tx = db.transaction(['contacts', 'syncQueue'], 'readonly');
        tx.objectStore('contacts').getAll().onsuccess = (e) => (out.contacts = e.target.result.map((c) => c.phone));
        tx.objectStore('syncQueue').getAll().onsuccess = (e) => (out.queue = e.target.result.map((q) => `${q.status}:${q.lastError ?? ''}`));
        tx.oncomplete = () => { db.close(); resolve(out); };
      };
    });
  });
const server = () => page.evaluate(async () => { const r = await fetch('/api/contacts'); return r.status === 200 ? (await r.json()).contacts.map((c) => c.phone) : `HTTP ${r.status}`; });
try {
  await page.goto('/contacts');
  for (const f of FORMATS) {
    const overlay = page.locator('div.fixed.inset-0');
    if (await overlay.count()) { console.log('OVERLAY:', (await overlay.first().innerText()).replace(/\s+/g, ' ').slice(0, 400)); await page.getByRole('button', { name: 'Not now' }).click(); }
    await page.getByLabel('Name').first().fill('Probe Contact');
    await page.getByLabel('Phone number').fill(f);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await sleep(1500);
    const err = await page.locator('[role="alert"], .text-red-700, p[id$="-error"]').allInnerTexts().catch(() => []);
    await sleep(MODE === 'signedIn' ? 6000 : 0);
    const l = await local();
    const s = MODE === 'signedIn' ? await server() : 'n/a';
    console.log(JSON.stringify({ input: f, uiErrors: err, local: l.contacts.slice(-1), queue: l.queue.slice(-1), serverLast: Array.isArray(s) ? s.slice(-1) : s, serverCount: Array.isArray(s) ? s.length : s }));
    // keep under the 5-contact plan limit: remove the contact again
    page.once('dialog', (d) => d.accept());
    const del = page.getByRole('button', { name: /Delete/ }).last();
    if (await del.count()) {
      await del.evaluate((el) => el.click());
      await page.locator('div.fixed button', { hasText: 'Delete' }).last().click();
      await sleep(2500);
    }
  }
} finally {
  if (MODE === 'signedIn') {
    await page.evaluate(async ({ password }) => {
      const csrf = (await (await fetch('/api/auth/csrf', { credentials: 'include' })).json()).csrfToken;
      await fetch('/api/users/delete', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ password }) });
    }, { password: PASSWORD }).catch(() => undefined);
  }
  await browser.close();
}
