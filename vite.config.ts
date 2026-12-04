/// <reference types="vitest/config" />
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

import { buildRobotsTxt, buildSitemapXml, normalizeSiteUrl } from './src/seo/routes';

/** Writes dist/sitemap.xml and dist/robots.txt from the SEO route table and VITE_SITE_URL. */
function seoFiles(): Plugin {
  let outDir = 'dist';
  let siteUrl = normalizeSiteUrl(undefined);
  return {
    name: 'sheguard-seo-files',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      siteUrl = normalizeSiteUrl(loadEnv(config.mode, config.root, 'VITE_').VITE_SITE_URL ?? process.env.VITE_SITE_URL);
    },
    closeBundle() {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(resolve(outDir, 'sitemap.xml'), buildSitemapXml(siteUrl));
      writeFileSync(resolve(outDir, 'robots.txt'), buildRobotsTxt(siteUrl));
    },
  };
}

export default defineConfig({
  plugins: [
    seoFiles(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // The manifest is hand-maintained in public/manifest.webmanifest and linked from index.html.
      manifest: false,
      includeAssets: ['icons/*.png', 'manifest.webmanifest'],
      // Registration is done manually in src/main.tsx (production only).
      injectRegister: null,
      devOptions: { enabled: false },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webp,woff2,json,webmanifest}'],
        // The 8 MB source logo is only used to derive icons; never precache it.
        globIgnores: ['brand/sheguard-logo.png', 'sitemap.xml', 'robots.txt', 'push-sw.js'],
        // Guardian alert handlers (push + notificationclick) live in public/push-sw.js.
        importScripts: ['/push-sw.js'],
        navigateFallback: '/index.html',
        // API calls must never be served from the SW fallback.
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          // Navigation: network first, falling back to cache (and the precached shell offline).
          {
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'sheguard-pages',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 20 },
            },
          },
          // i18n JSON and seeded services-directory data: cache first.
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              !url.pathname.startsWith('/api/') &&
              /(\/i18n\/|\/data\/).*\.json$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'sheguard-static-data',
              expiration: { maxEntries: 50 },
            },
          },
          // /api/chat and /api/sync (and all /api/*) are never cached.
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts', 'api/**/*.test.ts', 'db/**/*.test.ts'],
    passWithNoTests: true,
    // PGlite-backed files (server/, api/, db/) are heavy: under parallel load their beforeAll hooks
    // (in-memory database + migrations) exceeded 90 s on a 4-core machine, so files run one at a time.
    testTimeout: 90000,
    hookTimeout: 90000,
    maxWorkers: 1,
  },
});
