// Usage: node scripts/design-shots.mjs <baseUrl> <outDir> [prefix] [scheme]
import { chromium } from '@playwright/test';
const [base, out, prefix = 'shot', scheme = 'light'] = process.argv.slice(2);
const pages = ['/', '/features', '/pricing', '/login', '/signup', '/dashboard', '/sos', '/girl-ai', '/safety-center', '/contacts', '/journey', '/settings', '/admin'];
const sizes = [['m', 390, 844], ['d', 1440, 900]];
const browser = await chromium.launch({ channel: 'chrome' });
for (const [tag, w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  for (const p of pages) {
    try {
      await page.goto(base + p, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(700);
      const name = (p === '/' ? 'home' : p.slice(1).replace(/\//g, '-'));
      await page.screenshot({ path: `${out}/${prefix}-${name}-${tag}.png`, fullPage: false });
    } catch (e) { console.log('fail', p, tag, String(e).slice(0, 100)); }
  }
  await ctx.close();
}
await browser.close();
