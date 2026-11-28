# Installation Guide

## 1. Requirements

- Node.js (recent LTS) and npm
- A modern browser (Chrome tested; others not tested)
- Optional: an OpenAI-compatible API key for the Backend_Proxy

## 2. Install

```bash
git clone <your-repo-url> sheguard
cd sheguard
npm install
```

## 3. Environment (optional)

The app runs with no environment variables.

```bash
cp .env.example .env              # VITE_* values (client)
cp server/.env.example server/.env  # server values (only if you run the proxy)
```

`.env` and `server/.env` are git-ignored. Never put an API key in a `VITE_` variable. Full list with comments: [.env.example](.env.example).

| Variable | Purpose | When unset |
|---|---|---|
| `DATABASE_URL` | Postgres connection | Accounts and cloud sync unavailable |
| `ENCRYPTION_KEY`, `SESSION_SECRET` | Encryption / signing secrets | Sensitive-text routes report "encryption not configured" |
| `LLM_API_KEY`, `LLM_MODEL` (`LLM_PROVIDER`, `LLM_BASE_URL`) | Girl AI model | Girl AI runs in Local demo mode (not a real AI model) |
| `VISION_API_KEY` (`VISION_MODEL`, `VISION_BASE_URL`) | Image analysis | Image analysis unavailable |
| `ROUTING_BASE_URL` | Route estimates | "Route preview not configured" |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email | No email sent |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | SMS | SMS sending: awaiting configuration |
| `BLOB_READ_WRITE_TOKEN` | Attachment storage | Uploads unavailable |
| `CRON_SECRET` | Scheduled check-ins | Cron endpoint answers 503 |
| `SITE_URL`, `VITE_SITE_URL`, `ALLOWED_ORIGINS`, `PORT` | URLs and proxy | Local/default values |

## 4. Run the client

```bash
npm run dev
```

Open http://localhost:5173. The service worker is **off** in dev.

## 5. Test offline / PWA behaviour

```bash
npm run build
npm run preview
```

Open http://localhost:4173, let it load once, then use DevTools > Network > Offline and reload. See [OFFLINE_FUNCTIONALITY.md](OFFLINE_FUNCTIONALITY.md).

## 6. Run tests

```bash
npm test
```

The full run took about 64-73 seconds in the recorded report.

## 7. Run the optional server

```bash
npm run server
curl http://localhost:8787/api/health
```

Without `LLM_API_KEY` and `LLM_MODEL` this returns `{"configured":false}`. The browser app calls relative `/api/*` paths and `vite.config.ts` has no dev proxy, so in plain `npm run dev` the app stays in Local Demo Mode even if the server runs. To use the server from the app you need a same-origin setup (reverse proxy) or a code change that uses `VITE_API_BASE_URL`.

## 8. Deploy the frontend

See "Deployment" in [README.md](README.md): build to `dist/`, SPA fallback to `index.html` (Vercel rewrite or Cloudflare `_redirects`), HTTPS required.

## Troubleshooting

| Problem | Fix |
|---|---|
| 404 when refreshing `/sos` on a host | Add the SPA fallback rule |
| No service worker in dev | Expected. Use `npm run build && npm run preview` |
| Girl AI says "Local demo mode" | Expected unless a same-origin configured proxy is reachable |
| Port 8787 busy | Change `PORT` in `server/.env` |
| Server returns 403 `origin_not_allowed` | Add your origin to `ALLOWED_ORIGINS` |
