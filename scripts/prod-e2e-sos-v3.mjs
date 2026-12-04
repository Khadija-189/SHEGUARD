// Production end-to-end check of the SOS v3 flow (run by hand: node scripts/prod-e2e-sos-v3.mjs [baseUrl]).
// Uses headless system Chrome and a Pixel 7 profile. Creates a throw-away @example.com account and deletes it at the end.
// Real Web Push is used; guardian notifications are read from B's service worker registration.
import { chromium, devices } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'https://sheguard-phi.vercel.app';
const EMAIL = `sosv3-${Date.now()}@example.com`;
const PASSWORD = `pw-${Math.random().toString(36).slice(2)}-Aa1!`;
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
}
async function until(fn, timeoutMs, stepMs = 1000) {
  const start = Date.now();
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return { value: v, ms: Date.now() - start };
    if (Date.now() - start > timeoutMs) return { value: null, ms: Date.now() - start };
    await sleep(stepMs);
  }
}
const notifications = (page) =>
  page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const list = reg ? await reg.getNotifications() : [];
    return list.map((n) => ({ title: n.title, body: n.body, tag: n.tag, data: n.data, timestamp: n.timestamp }));
  });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const pixel = devices['Pixel 7'];
const ctxA = await browser.newContext({ ...pixel, baseURL: BASE, geolocation: { latitude: 31.5204, longitude: 74.3587, accuracy: 10 }, permissions: ['geolocation'] });
// Chrome refuses push subscriptions in non-persistent (incognito-like) contexts, so B uses a real profile.
const profileDir = mkdtempSync(join(tmpdir(), 'sheguard-b-'));
const { defaultBrowserType: _d, ...pixelNoType } = pixel;
const ctxB = await chromium.launchPersistentContext(profileDir, { ...pixelNoType, channel: 'chrome', headless: true, baseURL: BASE });
await ctxB.grantPermissions(['notifications'], { origin: BASE });
const A = await ctxA.newPage();
const B = ctxB.pages()[0] ?? (await ctxB.newPage());
let alertUrl = null;
let exitCode = 0;
try {
  // A signs up as "Aisha Test".
  await A.goto('/signup');
  await A.getByLabel('Your name').fill('Aisha Test');
  await A.getByLabel('Email').fill(EMAIL);
  await A.getByLabel('Password').fill(PASSWORD);
  await A.getByRole('button', { name: 'Sign up' }).click();
  await A.getByTestId('account-menu').waitFor({ timeout: 30000 }).catch(async () => {
    throw new Error(`signup did not sign in: ${(await A.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)}`);
  });
  record('A signs up with name "Aisha Test"', true);

  // A adds a contact and creates a guardian invite.
  await A.goto('/contacts');
  await A.getByLabel('Name').first().fill('Sara Guardian');
  await A.getByLabel('Phone number').fill('03001234567');
  await A.getByRole('button', { name: 'Save', exact: true }).click();
  // The invite needs the contact on the server; the sync queue uploads it shortly after saving.
  let msg = '';
  for (let i = 0; i < 6 && !msg; i++) {
    await sleep(3000);
    const inviteBtn = A.getByRole('button', { name: /Send alert invite/ }).first();
    await inviteBtn.waitFor({ timeout: 30000 });
    // A DOM click: the mobile bottom bar can sit over the button in the Pixel 7 viewport.
    await inviteBtn.evaluate((el) => el.click());
    msg = await A.getByTestId('invite-message').innerText({ timeout: 15000 }).catch(() => '');
  }
  if (!msg) throw new Error(`no invite: ${(await A.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400)}`);
  const inviteUrl = msg.match(/https?:\/\/\S+\/guardian\/\S+/)?.[0];
  record('A creates a guardian invite', Boolean(inviteUrl), inviteUrl ? 'link created' : 'no link');
  if (!inviteUrl) throw new Error('no invite');

  // B grants notifications and accepts.
  await B.goto(inviteUrl.replace(/^https?:\/\/[^/]+/, ''));
  await B.getByRole('button', { name: 'Turn on SOS alerts' }).click();
  const on = await B.getByText('SOS alerts are on for this phone').first().waitFor({ timeout: 45000 }).then(() => true, () => false);
  record('B accepts the invite and turns on alerts', on, on ? '' : (await B.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-300));
  if (!on) throw new Error('guardian not enabled');
  // The accept call must be finished on the server before A sends.
  await sleep(2000);

  // A taps SOS once: no countdown, no confirmation.
  await A.goto('/sos');
  const tapAt = Date.now();
  await A.getByRole('button', { name: /^SOS button\./ }).click();
  const noCountdown = (await A.getByTestId('sos-remaining').count()) === 0;
  const sent = await A.getByTestId('sos-sent').waitFor({ timeout: 40000 }).then(() => true, () => false);
  record('A one tap sends immediately (no countdown, no confirm)', noCountdown && sent, `sent state after ${Date.now() - tapAt} ms`);
  const hasCalls = (await A.getByTestId('call-police').count()) === 1 && (await A.getByTestId('call-rescue').count()) === 1;
  record('SOS screen shows Call Police 15 and Call Rescue 1122', hasCalls);

  const first = await until(async () => (await notifications(B)).find((n) => /^SOS from Aisha/.test(n.title)), 40000);
  record("B's service worker shows 'SOS from Aisha Test'", Boolean(first.value), first.value ? `title "${first.value.title}" after ${first.ms} ms` : 'no notification');
  alertUrl = first.value?.data?.alertUrl ?? null;
  record('Push carries the live alert page link', Boolean(alertUrl && /^\/alert\//.test(alertUrl)));

  // B opens the live page.
  const alertPage = await ctxB.newPage();
  await alertPage.goto(alertUrl);
  await alertPage.getByTestId('alert-name').waitFor({ timeout: 20000 });
  const name = await alertPage.getByTestId('alert-name').innerText();
  const coords1 = await alertPage.getByTestId('alert-coords').innerText();
  record('Alert page shows sender name, status and position', name === 'Aisha Test' && /31\.52040, 74\.35870/.test(coords1), `${name}; ${coords1}`);
  const robots = await (await ctxB.request.get(`${BASE}${alertUrl}`)).headers()['x-robots-tag'];
  record('Alert page is noindex', /noindex/.test(robots ?? ''), robots);

  // A's location changes: B's page follows.
  const moveAt = Date.now();
  await ctxA.setGeolocation({ latitude: 31.6001, longitude: 74.4002, accuracy: 10 });
  const moved = await until(async () => /31\.60010, 74\.40020/.test(await alertPage.getByTestId('alert-coords').innerText()), 90000, 2000);
  record('B alert page shows the new coordinates', Boolean(moved.value), `${Math.round((Date.now() - moveAt) / 1000)} s after the move (A sends every 30 s, B refreshes every 20 s)`);

  // A taps I'm safe.
  await A.getByTestId('sos-safe').click();
  await A.getByTestId('sos-safe-done').waitFor({ timeout: 30000 });
  const safeNote = await until(async () => (await notifications(B)).find((n) => /is safe now/.test(n.title)), 40000);
  record("B gets 'is safe now'", Boolean(safeNote.value), safeNote.value ? `"${safeNote.value.body}"` : 'none');
  const safeStatus = await until(async () => (await alertPage.getByTestId('alert-status').getAttribute('data-status')) === 'safe', 60000, 2000);
  record("B alert page shows status 'safe'", Boolean(safeStatus.value));

  // A goes offline, taps SOS, goes online: the delayed alert reaches B with the original time.
  await A.getByRole('button', { name: 'Start again' }).click();
  await ctxA.setOffline(true);
  const offlineTap = Date.now();
  await A.getByRole('button', { name: /^SOS button\./ }).click();
  const saved = await A.getByTestId('sos-queued').waitFor({ timeout: 30000 }).then(() => A.getByTestId('sos-queued').innerText(), () => null);
  record("Offline SOS shows 'Saved. It will be sent automatically…'", Boolean(saved && /Saved\. It will be sent automatically as soon as you have internet\./.test(saved)));
  await sleep(100000); // longer than the 90 s "delayed" threshold
  await ctxA.setOffline(false);
  const resent = await A.getByTestId('sos-sent').waitFor({ timeout: 60000 }).then(() => true, () => false);
  record('Queued SOS is sent automatically when the connection returns', resent);
  const delayed = await until(async () => (await notifications(B)).find((n) => /delayed, no signal/.test(n.title)), 60000);
  const expectedTime = await B.evaluate((ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), offlineTap);
  const okTime = delayed.value ? delayed.value.title.includes(expectedTime) || Math.abs(delayed.value.timestamp - offlineTap) < 120000 : false;
  record('Guardian push says delayed with the original time', Boolean(delayed.value) && okTime, delayed.value ? `"${delayed.value.title}" (pressed about ${expectedTime})` : 'none');
  const events = await A.evaluate(async () => (await (await fetch('/api/sos')).json()).events.filter((e) => e.mode === 'real').length);
  record('Exactly two real events exist (online one and the queued one: no duplicate)', events === 2, `${events}`);
} catch (e) {
  record('script error', false, String(e?.message ?? e).slice(0, 1500));
  exitCode = 1;
} finally {
  // Delete the test user.
  try {
    const status = await A.evaluate(
      async ({ password }) => {
        const csrf = (await (await fetch('/api/auth/csrf', { credentials: 'include' })).json()).csrfToken;
        const res = await fetch('/api/users/delete', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ password }) });
        return res.status;
      },
      { password: PASSWORD },
    );
    record('Test user deleted', status === 200 || status === 204, `HTTP ${status}`);
  } catch (e) {
    record('Test user deleted', false, String(e?.message ?? e).slice(0, 120));
  }
  await browser.close();
  await ctxB.close();
  rmSync(profileDir, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length || exitCode ? 1 : 0);
