# Deploying SHEGUARD to Vercel

The whole API is one Express app served by a single Vercel function (`api/index.ts`). `vercel.json` rewrites `/api/(.*)` to it (the original URL is preserved, so Express routes as usual). The SPA fallback rewrite explicitly excludes `/api/`. This keeps the project within the Hobby plan function limit.

## 1. Import the project
1. Push the repo to GitHub, then in Vercel choose **Add New > Project** and import it.
2. Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist` (both also set in `vercel.json`).
3. Do not deploy to production yet. Use a preview first (see step 7).

## 2. Create the database (Neon)
1. Create a Neon project and copy the pooled connection string (host ends in `.neon.tech`).
2. Set it as `DATABASE_URL` in Vercel. Neon hosts use the serverless driver. PGlite (`pglite://`) is dev/test only and is never used when `DATABASE_URL` is unset.

## 3. Run migrations from your laptop
```
DATABASE_URL='postgres://...neon.tech/...?sslmode=require' npm run db:migrate
```
If the production `DATABASE_URL` is a sensitive variable you cannot read locally, set a one-off `MIGRATION_SECRET` (32+ random chars) in Vercel, redeploy, call `curl -X POST -H "Authorization: Bearer $MIGRATION_SECRET" https://<domain>/api/admin/migrate`, then remove the variable and redeploy. Without it the route answers 404.

Migrations are not run during the Vercel build. The function does not read `db/migrations` at runtime, so no `includeFiles` is needed.

## 4. Secrets
Generate each with `openssl rand -base64 32` and add to Vercel (Settings > Environment Variables):

| Variable | Purpose |
| --- | --- |
| `ENCRYPTION_KEY` | AES-256-GCM key for sensitive columns. Losing it makes stored data unreadable. |
| `SESSION_SECRET` | Session-related signing/peppering. |
| `ATTACHMENT_SIGNING_KEY` | Signed attachment links (falls back to `SESSION_SECRET`). |
| `CRON_SECRET` | Vercel Cron sends it as `Authorization: Bearer ...`. |

Also set `SITE_URL` (your public origin, no trailing slash) and `ALLOWED_ORIGINS` if the API is called cross-origin.

## 5. Optional providers (status when unset)
| Variables | Status when unset |
| --- | --- |
| `LLM_API_KEY`, `LLM_MODEL` (`LLM_PROVIDER`, `LLM_BASE_URL`) | Girl AI runs in Local demo mode (not a real AI). |
| `VISION_API_KEY` (`VISION_MODEL`, `VISION_BASE_URL`) | Image analysis answers 503 `vision_not_configured`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | No email sent; reset/verification shown as unavailable. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | SMS sending: awaiting configuration. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (sensitive), `VAPID_SUBJECT` | Free guardian alerts (Web Push) are off: `/api/push/public-key` answers 503 and `services.push` is `not_configured`. Generate keys with `npx web-push generate-vapid-keys --json`; `VAPID_SUBJECT` is a `mailto:` contact. |
| `TWILIO_WEBHOOK_URL` | Derived from `SITE_URL`; webhook rejected if neither is set. |
| `BLOB_READ_WRITE_TOKEN` | Attachment uploads answer 503 `storage_not_configured`. |
| `ROUTING_BASE_URL` | "Route preview not configured". |

Twilio status callback URL: `https://<your-domain>/api/notifications/webhooks/twilio` (must match `TWILIO_WEBHOOK_URL` or `SITE_URL` exactly). Do not set `NODE_ENV` or `STORAGE_DRIVER` on Vercel.

## 6. First admin
Register an account in the app, then run:
```
DATABASE_URL='...' npm run admin:grant -- you@example.com
```

## 7. Preview first
Deploy the branch as a preview and test against it: `/api/health`, sign-up/sign-in, an SOS, and `/api/cron/check-ins` with the bearer secret. Merge to `main` (production) only after the preview passes.

## 8. Cron limits
`vercel.json` schedules `GET /api/cron/check-ins` once a day (`0 3 * * *`). Hobby plans allow cron jobs to run at most once per day, so overdue check-ins are processed with up to a day of delay. Without `CRON_SECRET` the endpoint answers 503 `cron_not_configured`. A Pro plan allows more frequent schedules.

## Native dependencies
`@node-rs/argon2` ships prebuilt Linux binaries that work on Vercel's Node runtime. `@electric-sql/pglite` is a devDependency.

## ESM import specifiers (Vercel runtime)

`package.json` is `"type": "module"`, and `@vercel/node` compiles `.ts` to `.js` without rewriting import specifiers. All relative imports in backend code (`api/`, `server/`, `db/`, `src/shared/`) therefore use the `.js` extension (for example `import { createApp } from '../server/index.js'`). TypeScript, tsx, Vite and Vitest resolve these to the `.ts` sources. Do not write `.ts` or extensionless relative imports there; `server/esmSpecifiers.test.ts` fails if you do. `@electric-sql/pglite` is a devDependency and is only loaded through dynamic `import()` for `pglite://` URLs.
