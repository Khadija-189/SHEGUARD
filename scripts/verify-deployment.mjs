#!/usr/bin/env node
// Usage: npm run verify:deploy -- <base-url> [--domain=<production host>]
// Exits non-zero if any check fails. Run before reporting a deployment as successful.
const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--')) || '').replace(/\/+$/, '');
const domain = (args.find((a) => a.startsWith('--domain=')) || '--domain=sheguard-phi.vercel.app').slice(9);
if (!/^https?:\/\//.test(base)) {
  console.error('Usage: verify-deployment.mjs <base-url> [--domain=host]');
  process.exit(2);
}

const results = [];
const record = (name, ok, detail) => results.push({ name, ok, detail });

async function get(path) {
  const res = await fetch(base + path, { redirect: 'follow', headers: { 'user-agent': 'sheguard-verify' } });
  const text = await res.text();
  return { res, text, type: res.headers.get('content-type') || '' };
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || '');
  } catch (e) {
    record(name, false, e instanceof Error ? e.message : String(e));
  }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const isHtml = (r) => /text\/html/i.test(r.type) || /^\s*<!doctype html|^\s*<html/i.test(r.text);

let home;
await check('home page', async () => {
  home = await get('/');
  must(home.res.status === 200, `status ${home.res.status}`);
  must(isHtml(home), `not HTML (${home.type})`);
  must(/SHEGUARD/.test(home.text), 'missing "SHEGUARD"');
});

await check('deep link /dashboard (SPA fallback)', async () => {
  const r = await get('/dashboard');
  must(r.res.status === 200, `status ${r.res.status}`);
  must(isHtml(r), `not HTML (${r.type})`);
});

await check('prerendered /features', async () => {
  const r = await get('/features');
  must(r.res.status === 200, `status ${r.res.status}`);
  must(isHtml(r), 'not HTML');
  const t = /<title>([^<]*)<\/title>/i.exec(r.text)?.[1]?.trim();
  must(t, 'no <title>');
  const homeTitle = /<title>([^<]*)<\/title>/i.exec(home?.text || '')?.[1]?.trim();
  must(t !== homeTitle, `title identical to home ("${t}"), page not prerendered`);
  return t;
});

await check('/api/health', async () => {
  const r = await get('/api/health');
  must(!isHtml(r), 'got HTML: API rewrite is broken');
  must(r.res.status === 200, `status ${r.res.status}`);
  must(/json/i.test(r.type), `not JSON (${r.type})`);
  let j;
  try { j = JSON.parse(r.text); } catch { throw new Error('invalid JSON'); }
  must(j && typeof j.services === 'object' && j.services, 'missing "services"');
  return Object.entries(j.services).map(([k, v]) => `${k}=${v}`).join(' ');
});

await check('/sitemap.xml', async () => {
  const r = await get('/sitemap.xml');
  must(r.res.status === 200, `status ${r.res.status}`);
  must(/xml/i.test(r.type) || /^\s*<\?xml|<urlset/i.test(r.text), `not XML (${r.type})`);
  must(!isHtml(r) || /<urlset/.test(r.text), 'HTML returned');
  must(r.text.includes(domain), `does not contain ${domain}`);
});

await check('/robots.txt', async () => {
  const r = await get('/robots.txt');
  must(r.res.status === 200, `status ${r.res.status}`);
  must(!isHtml(r), 'HTML returned');
  must(/^sitemap:/im.test(r.text), 'no Sitemap line');
});

await check('/manifest.webmanifest', async () => {
  const r = await get('/manifest.webmanifest');
  must(r.res.status === 200, `status ${r.res.status}`);
  let j;
  try { j = JSON.parse(r.text); } catch { throw new Error('not JSON'); }
  must(j.name === 'SHEGUARD', `name is "${j.name}"`);
  must(Array.isArray(j.shortcuts) && j.shortcuts.length > 0, 'no shortcuts');
  must(j.display === 'standalone', `display is "${j.display}"`);
  must(j.start_url === '/dashboard', `start_url is "${j.start_url}"`);
});

await check('/sw.js', async () => {
  const r = await get('/sw.js');
  must(r.res.status === 200, `status ${r.res.status}`);
  must(!isHtml(r), 'HTML returned');
});

await check('security headers', async () => {
  const { res } = await get('/');
  const want = ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'permissions-policy'];
  if (base.startsWith('https:')) want.push('strict-transport-security'); // HSTS only applies over HTTPS
  const missing = want.filter((h) => !res.headers.get(h));
  must(!missing.length, `missing: ${missing.join(', ')}`);
});

const w = Math.max(...results.map((r) => r.name.length));
console.log(`\nDeployment verification: ${base}\n`);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.detail}`);
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  console.error(`FAILED: ${failed.map((f) => f.name).join('; ')}`);
  process.exit(1);
}
