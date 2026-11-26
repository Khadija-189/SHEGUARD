/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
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
        globPatterns: ['**/*.{js,css,html,png,svg,json,webmanifest}'],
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
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
    passWithNoTests: true,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
