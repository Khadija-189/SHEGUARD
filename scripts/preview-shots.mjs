// Usage: node scripts/preview-shots.mjs <outDir> [prefix] [light|dark] [remoteBaseUrl]
// Without remoteBaseUrl it serves dist/ via `vite preview`; with it, it shoots that site (e.g. production).
// Starts `vite preview` on dist/, reports horizontal overflow culprits at 390px, takes screenshots, then stops.
import { preview } from 'vite';
import { chromium } from '@playwright/test';
const [out = '/tmp/shots', prefix = 'shot', scheme = 'light', remote] = process.argv.slice(2);
const server = remote ? null : await preview({ preview: { port: 4317, strictPort: true } });
const base = remote ?? 'http://localhost:4317';
const pages = ['/', '/pricing', '/login', '/dashboard', '/sos', '/girl-ai'];
const sizes = [['m', 390, 844], ['d', 1440, 900]];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [tag, w, h] of sizes) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    // vite preview has no API; answer like a signed-out production backend instead of the SPA fallback.
    if (!remote) await page.route('**/api/**', (r) => r.fulfill({ status: 401, json: { error: 'unauthorized' } }));
    for (const p of pages) {
      await page.goto(base + p, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const info = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const bad = [];
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect();
          if (r.right > vw + 1 && r.width > 0) bad.push(`${el.tagName}.${String(el.className).slice(0, 80)} right=${Math.round(r.right)}`);
        }
        return { sw: document.documentElement.scrollWidth, vw, bad: bad.slice(0, 6) };
      });
      if (info.sw > info.vw) console.log('OVERFLOW', p, tag, JSON.stringify(info));
      const name = p === '/' ? 'home' : p.slice(1);
      await page.screenshot({ path: `${out}/${prefix}-${name}-${tag}.png` });
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  if (server) await new Promise((r) => server.httpServer.close(r));
}
console.log('done');
