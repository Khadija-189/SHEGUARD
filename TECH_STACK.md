# Tech Stack

Versions come from `package.json`.

## Frontend

| Part | Choice | Why |
|---|---|---|
| UI | React 19 + TypeScript (strict) | Typed components, common skills |
| Build | Vite 8 | Fast dev server, static output |
| Styling | Tailwind CSS 3 + PostCSS | Plum/purple/lavender theme, mobile-first |
| Routing | react-router-dom 7 | Client-side routes (`/sos`, `/contacts`, ...) |
| Icons | lucide-react | |
| Storage | IndexedDB via `idb`; LocalStorage for settings | Offline, no server |
| PWA | `vite-plugin-pwa` + `workbox-window` | Service worker, precache, manifest in `public/manifest.webmanifest` |
| i18n | JSON files (`src/i18n/en.json`, `ur.json`, `ur-Roman.json`) | English fallback for missing keys; `dir="rtl"` for Urdu |

Service worker strategy (`vite.config.ts`): precache app shell and static files; `NetworkFirst` (3s timeout) for navigation; `CacheFirst` for i18n/data JSON; `NetworkOnly` for `/api/*`; navigate fallback `/index.html` excluding `/api/`.

## Backend (optional)

Node + Express 5, `cors`, run with `tsx` (`server/index.ts`). Routes: `GET /api/health`, `POST /api/chat`, `POST /api/sync`. OpenAI-compatible chat adapter (`server/llmClient.ts`) with a 30s timeout and a Safety_Rules system prompt (`server/safetyRules.ts`). Reads config from `server/.env`.

## Browser APIs used

Geolocation, IndexedDB, Service Worker, Web Crypto (PBKDF2 for PIN hashes), Web Share (feature-detected), `sms:` links.

## Testing

Vitest 5 + jsdom, Testing Library, `fake-indexeddb`, `fast-check` (used in `resourceAdminService.test.ts`), `supertest` (installed; no server test file exists in the repo). 14 test files. See [TESTING_REPORT.md](TESTING_REPORT.md).

## Not used

No database server, no auth provider, no payment provider, no analytics, no native code.
