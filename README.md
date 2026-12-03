# SHEGUARD

**Your Safety, Your Power.**

SHEGUARD is a women's safety web app (PWA) built for Pakistan. It works in the browser, keeps data on the device, and still opens offline after the first visit.

> **v2 status:** the v2 completion report is [FINAL_REPORT.md](FINAL_REPORT.md) and the honesty status of every capability is [docs/STATUS.md](docs/STATUS.md). v2 lives on branch `phase-d-girl-ai-wip`; its Vercel preview is not verified and production still runs v1.

> **Important / Ahem baat:** SHEGUARD is a prototype. It does **not** replace police, medical, legal or emergency services. It cannot send an SMS by itself, cannot call anyone, and cannot run in the background. In real danger, call your local emergency number first.

## Problem statement

Women in Pakistan often face harassment, unsafe travel and domestic pressure. At the same moment of danger they need three things fast: tell someone I trust, find the right helpline, and get calm guidance. Most apps need constant internet, an account, or send data to a server.

*(Roman Urdu: Khatray ke waqt aurat ko jaldi trusted logon ko batana, sahi helpline dhoondna aur sahi rehnumai chahiye hoti hai. Aksar apps ko internet aur account chahiye hota hai.)*

## Solution

- One-screen **SOS** flow: hold or double-tap, short countdown, then a prepared SMS with a map link for your trusted contacts. **You** press send in your SMS app.
- **Offline Safety Center**: instructions, saved contacts and emergency numbers readable without internet.
- **Girl AI**: a supportive chat. By default it is a *local demo with prewritten replies*, not a real AI. An optional server can connect a real LLM.
- Data stays in the browser (IndexedDB / LocalStorage) unless you create an account and a backend with a database is configured; then contacts, SOS records, journeys, incidents and consent are also stored on the server through the offline queue. No payment.

## Features

Short list. Full table with status and requirements: [FEATURES.md](FEATURES.md). Honesty status of every v2 capability and known limitations: [docs/STATUS.md](docs/STATUS.md).

- Trusted Contacts (add, edit, delete, primary, share toggle)
- SOS with countdown, cancel, **Test Mode**, location, SMS link
- Floating SOS button (inside the app only)
- Emergency Services directory (Pakistan seed numbers; 15, 1122, 115 and 1043 verified with sources on 2026-11-29, Fire 16 unverified)
- Offline Safety Center and installable PWA
- Girl AI (local demo by default; optional proxy)
- Journey Planner, Safe Places, Incident Documentation, Safety History
- Fake Call simulation, Duress PIN setup/test (prototype)
- Resource Admin (edit/import/export service entries as JSON)
- Languages: English, Urdu, Roman Urdu (partial, see limitations)
- Pricing page: Free / Premium / Organization (information only)

## Screenshots

| Page | Desktop | Mobile |
|---|---|---|
| Landing | ![Landing desktop](docs/screenshots/landing-desktop.png) | ![Landing mobile](docs/screenshots/landing-mobile.png) |
| Dashboard | ![Dashboard desktop](docs/screenshots/dashboard-desktop.png) | ![Dashboard mobile](docs/screenshots/dashboard-mobile.png) |
| SOS | ![SOS desktop](docs/screenshots/sos-desktop.png) | ![SOS mobile](docs/screenshots/sos-mobile.png) |
| Trusted Contacts | ![Contacts desktop](docs/screenshots/contacts-desktop.png) | ![Contacts mobile](docs/screenshots/contacts-mobile.png) |
| Offline Safety Center | ![Safety center desktop](docs/screenshots/safety-center-desktop.png) | ![Safety center mobile](docs/screenshots/safety-center-mobile.png) |

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS, React Router, IndexedDB (`idb`), `vite-plugin-pwa` (Workbox), Lucide icons; Node + Express backend proxy (optional); Vitest, Testing Library, fast-check, supertest. Details: [TECH_STACK.md](TECH_STACK.md).

## Install

Needs Node.js (a recent LTS) and npm.

```bash
npm install
cp .env.example .env     # optional; the app runs with all values empty
```

More detail: [INSTALLATION_GUIDE.md](INSTALLATION_GUIDE.md).

## Run

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server (http://localhost:5173). Service worker is disabled in dev. |
| `npm run build` | `tsc -b && vite build` into `dist/` |
| `npm run preview` | Serve the production build (http://localhost:4173). Use this to test offline/PWA. |
| `npm test` | `vitest run` (client and server test files) |
| `npm run server` | Start the optional Backend_Proxy (`tsx server/index.ts`, default port 8787) |
| `npm run dev:server` | Same, with watch mode |
| `npm run server:pglite` | Start the server with an embedded PGlite database in `./.data/pglite` (dev/test only, no Postgres needed). Needs the app and `/api` on one origin; see [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md). |
| `npm run db:generate` / `npm run db:migrate` | Create / apply Drizzle migrations (`db/migrations`) |

### Optional: real AI through the proxy

1. `cp server/.env.example server/.env`, then set `LLM_MODEL`, `LLM_API_KEY` (and optionally `LLM_BASE_URL`, `ALLOWED_ORIGINS`).
2. `npm run server`
3. Check: `curl http://localhost:8787/api/health` should return `{"configured":true}`.

Production AI: the live deployment uses Google Gemini through its OpenAI-compatible endpoint (`LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-flash-lite-latest`, `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, and the same values with the `VISION_` prefix for image analysis). Set the key only in your host's environment. On Google's free tier, Google may use submitted content to improve its products and daily limits apply, so the app tells users that messages (and images they choose to analyse) go to the provider, and asks them to avoid identifying details. Danger and self-harm messages are answered by built-in safety replies and not sent to the model. `/api/health` exposes a non-secret `aiProvider` label.

AI configuration: `LLM_API_KEY` and `LLM_MODEL` are required, `LLM_BASE_URL` (default `https://api.openai.com/v1`, any OpenAI-compatible endpoint) and `LLM_PROVIDER` (default `openai`, `none` disables it) are optional. Without a key and model the AI is "not configured" and Girl AI stays in **Local demo mode (not a real AI model)** with the note "AI not configured". If the provider fails or times out (30 s, one retry on 429/5xx), the reply is a local demo reply with the note "AI temporarily unavailable, using local demo". Signed-in users are limited to 20 chats per minute and 30 per hour; anonymous users are limited per IP. When the limit is hit the app shows "Rate limit reached, try again in N seconds".

**Honest note:** the browser code calls the relative paths `/api/health` and `/api/chat`, and `vite.config.ts` has no dev proxy. `VITE_API_BASE_URL` is not read by the code yet. So the proxy only works when it is served from the same origin as the app (for example behind a reverse proxy). Otherwise the app silently stays in Local Demo Mode. This was **not tested** with a real LLM (see TESTING_REPORT.md). Details: [API_DOCUMENTATION.md](API_DOCUMENTATION.md).

## Deployment (frontend)
The frontend is a static SPA. Build with `npm run build` and deploy `dist/`. Routes like `/sos` are client-side, so the host must fall back to `index.html`.

**Vercel**: the repo contains `vercel.json` (build `npm run build`, output `dist`, SPA rewrite that skips assets, `Cache-Control: no-cache` for `sw.js` and `index.html`). Import the GitHub repo in the Vercel dashboard (framework Vite) and deploy, or run `npx vercel login` then `npx vercel --prod`.

**Cloudflare Pages**: build command `npm run build`, output directory `dist`. `public/_redirects` (`/*  /index.html  200`) is included.

**Backend is not deployed with the static site.** The Express proxy in `server/` is a separate Node service. On a static deployment `/api/health` is unavailable, so Girl AI runs in **Local demo mode** and the sync queue stays **local-only**. Serve over HTTPS (needed for the service worker, geolocation and install prompt). If you deploy the proxy, set `ALLOWED_ORIGINS` to your site URL and route `/api/*` to it on the same origin.
## Testing

`npm test`. Latest recorded result in [TESTING_REPORT.md](TESTING_REPORT.md): 30 test files, 184 tests passed (v2 Phase B); build and server/api type checks passed; a headless-Chrome sign-up, log-in, log-out and account-deletion run passed against an embedded PGlite database; real-Chrome offline checks passed; a 390px overflow bug was found and fixed. Many things are explicitly **not tested** (real phone SMS handoff, real LLM, real geolocation success, Safari/Firefox, 768px/1280px layout). Only what that report says is claimed as tested.

## Limitations (please read)

- **Pakistan numbers:** 15, 1122, 115 and **1043 (Punjab Women Helpline, Punjab only)** were verified on 2026-11-29 and link to their sources. **Fire Brigade 16 is unverified** and the UI says so. Coverage differs by city and district; confirm before relying on any number.
- **Urdu and Roman Urdu are partial** and not reviewed by a native speaker. Missing keys fall back to English.
- **SMS needs cellular service** and a device that handles `sms:` links. The app only opens the SMS app; **the user presses send**. Delivery is never claimed.
- **No over-app overlay.** The floating SOS button works only inside SHEGUARD.
- **No background tracking** and no live location streaming.
- **Local storage is not encrypted.** Anyone with access to the unlocked device/browser profile can read it. The Duress PIN does not lock the app.
- **Girl AI local demo is not a real AI.** Replies are prewritten by topic and labelled so.
- **Premium and Organization plans are "Coming soon" labels only.** No payments, no subscriptions.
- **Missed check-ins are swept once a day on Vercel Hobby.** Hobby cron jobs can run only once per day ([Vercel docs](https://vercel.com/docs/cron-jobs/usage-and-pricing)), so real-time missed-check-in alerts need the Pro plan or an external scheduler that calls `GET /api/cron/check-ins` with `Authorization: Bearer $CRON_SECRET`. Alerts also need a configured SMS provider; otherwise check-ins are marked missed and nothing is sent.
- Sync is a reference prototype: queue metadata only, and the sample server does not store anything.

## Future work

Native Android/iOS apps, Android overlay, background check-ins, multi-user Journey Buddy, satellite SOS, university admin dashboard, advanced AI personalization, institutional integrations. These are **planned only**. See [FUTURE_SCOPE.md](FUTURE_SCOPE.md) and [docs/NATIVE_ASSESSMENT.md](docs/NATIVE_ASSESSMENT.md).

## More documents

[PROJECT_DOCUMENTATION.md](PROJECT_DOCUMENTATION.md) · [FEATURES.md](FEATURES.md) · [TECH_STACK.md](TECH_STACK.md) · [INSTALLATION_GUIDE.md](INSTALLATION_GUIDE.md) · [OFFLINE_FUNCTIONALITY.md](OFFLINE_FUNCTIONALITY.md) · [API_DOCUMENTATION.md](API_DOCUMENTATION.md) · [TESTING_REPORT.md](TESTING_REPORT.md) · [FUTURE_SCOPE.md](FUTURE_SCOPE.md) · [PRESENTATION.md](PRESENTATION.md) · [HACKATHON_PITCH.md](HACKATHON_PITCH.md) · [DEMO_GUIDE.md](DEMO_GUIDE.md) · [JUDGES_QA.md](JUDGES_QA.md)

## SEO prerendering (Public_Site)

`npm run build` runs `scripts/prerender.mjs` as a `postbuild` step. It builds `src/entry-server.tsx` with Vite SSR and renders each Public_Site route (the list in `src/seo/routes.ts`) with `react-dom/server` into `dist/index.html` and `dist/<route>/index.html`. Each file contains the route's `h1`, body content, title, description, canonical, Open Graph/Twitter tags and JSON-LD, with no JavaScript needed. No browser is required, so it runs on Vercel.

Decision (see `.kiro/specs/sheguard-v2-platform/design.md`, "SEO strategy for the SPA"): only public marketing routes are prerendered. Authenticated routes stay client-rendered, `noindex` SPA routes. Full SSR (Next.js) was rejected because it would rewrite the routing and build system.

- The client still mounts with `createRoot`. `src/main.tsx` discards the prerendered markup when the current path differs from `data-prerender`, so `/dashboard` served from the SPA fallback (`/index.html`, which is the prerendered home page) boots cleanly.
- Vercel serves the static files before applying the SPA rewrite, so `/features` gets its own HTML while app routes fall back to `index.html`.
- If prerendering fails, it prints a `prerender: SKIPPED` warning and leaves the normal SPA build intact.
- `vite preview` does not serve `dist/<route>/index.html` for extensionless URLs; check with `/features/` locally.

## Brand assets

`public/brand/sheguard-logo.png` (8 MB) is the master logo and a build input only. `scripts/generate-brand-assets.mjs` derives the small WebP and icon files from it, and the postbuild step removes the master from `dist/` so it is never deployed or precached.

## Google Search Console readiness

`npm run verify:seo` checks the built `dist/` output (titles, descriptions, canonicals, Open Graph, JSON-LD, `sitemap.xml`, `robots.txt`). Run it after `npm run build`.

Status: the site is **not yet verified in Google Search Console and is not yet indexed**. To get there:

1. Add the production URL as a property in Search Console and verify ownership, either with a DNS TXT record or by adding the HTML verification meta tag to `index.html`.
2. Submit `<SITE_URL>/sitemap.xml` under Sitemaps.
3. Use URL Inspection to request indexing of the home page. Indexing and ranking are decided by Google and are not guaranteed.
