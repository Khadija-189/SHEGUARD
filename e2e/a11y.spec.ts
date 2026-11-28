import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signUp, uniqueEmail } from './helpers';

const PUBLIC = ['/', '/features', '/how-it-works', '/safety', '/privacy-and-security', '/about', '/contact', '/faq', '/pricing', '/login'];
const AUTHED = ['/dashboard', '/sos', '/girl-ai', '/settings'];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function audit(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    bad.map((v) => `${v.id} [${v.impact}]: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    path,
  ).toEqual([]);
}

async function noOverflow(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll, `${path} @${width}`).toBeLessThanOrEqual(inner);
}

test.describe('axe: public pages', () => {
  for (const p of PUBLIC) test(`no serious/critical violations on ${p}`, ({ page }) => audit(page, p));
});

test.describe.serial('axe + viewport: signed in', () => {
  let page: Page;
  test.beforeAll(async ({ browser, baseURL }) => {
    page = await (await browser.newContext({ baseURL })).newPage(); // one sign-up only (auth is rate limited)
    await signUp(page, uniqueEmail());
  });
  test.afterAll(async () => {
    await page.context().close();
  });
  for (const p of AUTHED) test(`no serious/critical violations on ${p}`, () => audit(page, p));
  for (const w of [360, 768, 1280])
    test(`no horizontal scroll at ${w}px (signed in)`, async () => {
      for (const p of AUTHED) await noOverflow(page, p, w);
    });
});

test.describe('viewport: public pages', () => {
  for (const w of [360, 768, 1280])
    test(`no horizontal scroll at ${w}px (public)`, async ({ page }) => {
      for (const p of PUBLIC) await noOverflow(page, p, w);
    });
});
