// Verifies SEO metadata of the built output in dist/. Run after `npm run build`.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist');
const errors = [];
const fail = (m) => errors.push(m);
const read = (p) => readFileSync(p, 'utf8');

const routesSrc = read(join(root, 'src/seo/routes.ts'));
const defaultSite = /DEFAULT_SITE_URL\s*=\s*'([^']+)'/.exec(routesSrc)?.[1];
const SITE = (process.env.SITE_URL || process.env.VITE_SITE_URL || defaultSite || '').replace(/\/+$/, '');
const table = routesSrc.slice(routesSrc.indexOf('PUBLIC_ROUTE_SEO'));
const paths = [...table.slice(0, table.indexOf('];')).matchAll(/path:\s*'([^']+)'/g)].map((m) => m[1]);
if (!SITE) fail('Cannot determine site URL');
if (paths.length === 0) fail('No public routes found in src/seo/routes.ts');

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? decode(m[2] ?? m[3]) : undefined;
};
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => m[0]);
const meta = (html, key, val) => tags(html, 'meta').filter((t) => attr(t, key) === val);

const titles = new Map();
const descs = new Map();

for (const p of paths) {
  const file = p === '/' ? join(dist, 'index.html') : join(dist, p, 'index.html');
  if (!existsSync(file)) { fail(`${p}: missing ${file}`); continue; }
  const html = read(file);
  const at = (m) => fail(`${p}: ${m}`);

  const t = [...html.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)];
  if (t.length !== 1) at(`expected exactly one <title>, found ${t.length}`);
  else {
    const title = decode(t[0][1].trim());
    if (!title) at('empty <title>');
    if (titles.has(title)) at(`duplicate title also used by ${titles.get(title)}`);
    titles.set(title, p);
  }

  const d = meta(html, 'name', 'description');
  if (d.length !== 1) at(`expected exactly one meta description, found ${d.length}`);
  else {
    const c = (attr(d[0], 'content') || '').trim();
    if (!c) at('empty meta description');
    if (descs.has(c)) at(`duplicate description also used by ${descs.get(c)}`);
    descs.set(c, p);
  }

  const canon = tags(html, 'link').filter((l) => attr(l, 'rel') === 'canonical');
  const expectUrl = SITE + (p === '/' ? '/' : p);
  if (canon.length !== 1) at(`expected exactly one canonical, found ${canon.length}`);
  else if (attr(canon[0], 'href') !== expectUrl) at(`canonical ${attr(canon[0], 'href')} != ${expectUrl}`);

  for (const k of ['og:title', 'og:description', 'og:url', 'og:image']) {
    const m = meta(html, 'property', k);
    if (m.length === 0 || !(attr(m[0], 'content') || '').trim()) at(`missing ${k}`);
  }
  if (!meta(html, 'name', 'twitter:card').length) at('missing twitter:card');
  const robots = meta(html, 'name', 'robots').map((m) => attr(m, 'content') || '');
  if (robots.some((r) => /noindex/i.test(r))) at('public page is noindex');

  const h1 = (html.match(/<h1\b/gi) || []).length;
  if (h1 !== 1) at(`expected exactly one <h1>, found ${h1}`);

  const types = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1]);
      for (const x of Array.isArray(j) ? j : [j]) types.push(x['@type']);
    } catch (e) { at(`invalid JSON-LD: ${e.message}`); }
  }
  if (p === '/') for (const ty of ['Organization', 'WebSite']) if (!types.includes(ty)) at(`missing JSON-LD ${ty}`);
  if (p === '/faq' && !types.includes('FAQPage')) at('missing JSON-LD FAQPage');
}

// sitemap
const smPath = join(dist, 'sitemap.xml');
if (!existsSync(smPath)) fail('missing dist/sitemap.xml');
else {
  const locs = [...read(smPath).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  const want = paths.map((p) => SITE + (p === '/' ? '/' : p));
  for (const w of want) if (!locs.includes(w)) fail(`sitemap missing ${w}`);
  for (const l of locs) if (!want.includes(l)) fail(`sitemap has non-public/unknown URL ${l}`);
  if (new Set(locs).size !== locs.length) fail('sitemap has duplicate URLs');
}

// robots
const rbPath = join(dist, 'robots.txt');
if (!existsSync(rbPath)) fail('missing dist/robots.txt');
else {
  const rb = read(rbPath);
  if (!rb.includes(`Sitemap: ${SITE}/sitemap.xml`)) fail(`robots.txt must reference ${SITE}/sitemap.xml`);
  for (const m of rb.matchAll(/^\s*Disallow:\s*(\S*)/gim)) {
    const rule = m[1];
    if (rule === '/' ) fail('robots.txt disallows everything');
    else if (rule && paths.some((p) => p !== '/' && (p === rule || p.startsWith(rule)))) fail(`robots.txt Disallow ${rule} blocks a public page`);
  }
}

// app routes are not prerendered; noindex logic exists
for (const r of ['dashboard', 'settings', 'login', 'admin']) {
  if (existsSync(join(dist, r, 'index.html'))) fail(`app route /${r} must not be prerendered`);
}
const headSrc = read(join(root, 'src/seo/head.ts'));
const seoSrc = read(join(root, 'src/seo/Seo.tsx'));
if (!/noindex,\s*nofollow/.test(headSrc) || !/noindex:\s*true/.test(seoSrc)) fail('noindex logic missing in src/seo');

if (errors.length) {
  console.error(`SEO verification FAILED (${errors.length}):`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`SEO verification passed: ${paths.length} public routes, sitemap, robots, noindex logic.`);
