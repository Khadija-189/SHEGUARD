/**
 * postbuild: prerender every Public_Site route to static HTML in dist/.
 *
 * Method: build src/entry-server.tsx with Vite SSR, then render each route with
 * react-dom/server + StaticRouter. No browser is needed, so it works on Vercel.
 * Layout: dist/index.html (home) and dist/<route>/index.html. The prerendered
 * root carries data-prerender="<path>"; src/main.tsx discards it on any other
 * path, so the SPA fallback (service worker / Vercel rewrite to /index.html) still
 * boots cleanly for app routes. If anything fails, a warning is printed and the
 * plain SPA build in dist/ is left untouched (exit code 0).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const ssrOut = resolve(root, 'node_modules/.cache/sheguard-ssr');
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function tagHtml({ tag, attrs, text }) {
  const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  if (tag === 'script') return `<script${a} data-seo>${(text ?? '').replace(/</g, '\\u003c')}</script>`;
  return `<${tag}${a} data-seo />`;
}
async function main() {
  const shellPath = resolve(dist, 'index.html');
  if (!existsSync(shellPath)) throw new Error('dist/index.html not found; run vite build first');
  const shell = readFileSync(shellPath, 'utf8');
  if (!shell.includes('<div id="root"></div>')) {
    throw new Error('dist/index.html has no empty root (already prerendered?)');
  }
  const [{ build }, { default: react }] = await Promise.all([import('vite'), import('@vitejs/plugin-react')]);
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    plugins: [react()],
    build: { ssr: resolve(root, 'src/entry-server.tsx'), outDir: ssrOut, emptyOutDir: true, copyPublicDir: false },
  });
  const mod = await import(pathToFileURL(resolve(ssrOut, 'entry-server.js')).href);
  const pages = mod.PUBLIC_PATHS.map((path) => {
    const { html, title, tags } = mod.render(path);
    const out = shell
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(title).replace(/&quot;/g, '"')}</title>`)
      .replace('</head>', `    ${tags.map(tagHtml).join('\n    ')}\n  </head>`)
      .replace('<div id="root"></div>', `<div id="root" data-prerender="${path}">${html}</div>`);
    return { path, out };
  });
  // Write after all routes rendered so a failure leaves dist/ untouched.
  for (const { path, out } of pages) {
    const file = path === '/' ? shellPath : resolve(dist, path.slice(1), 'index.html');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, out);
  }
  console.log(`prerender: wrote ${pages.length} Public_Site pages to dist/`);
}
main()
  .catch((err) => {
    console.warn(`prerender: SKIPPED (${err instanceof Error ? err.message : err}). The SPA build in dist/ is unchanged.`);
  })
  .finally(() => {
    rmSync(ssrOut, { recursive: true, force: true });
    // The 8 MB master logo is only a build input; never ship it.
    rmSync(resolve(dist, 'brand/sheguard-logo.png'), { force: true });
  });
