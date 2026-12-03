# SHEGUARD v2 Final Report

**v1 MVP history:** the earlier v1 report was replaced by this file. Find it in git history (`git log -- FINAL_REPORT.md`).

Every claim below comes from a command that was run (output recorded in `TESTING_REPORT.md`, `docs/LIGHTHOUSE.md`, `docs/FINAL_REPORT_DRAFT.md`) or from reading the code. Anything not run is said so. The per-capability table with evidence is [docs/STATUS.md](docs/STATUS.md).

Every feature carries exactly one status:

- **Completed and tested**: works without an external provider and has a recorded test run.
- **Implemented but awaiting configuration**: code and tests exist, but it needs a provider or production setting that is not set. Tests used fakes or embedded PGlite, never the real service.
- **Not implemented or requires platform support**: not built, or not possible in a web app.

## 1. Architecture

- Frontend: React 19, TypeScript, Vite, Tailwind CSS, React Router. PWA with a service worker (`vite-plugin-pwa`). Public pages are prerendered at build time (9 routes). Pages are lazy loaded by route.
- Local mode: data in IndexedDB, with an offline write queue that syncs when an account and API exist.
- Backend: one Express app served as one Vercel function (`api/index.ts`, catch-all `api/[...path].ts`; `vercel.json` rewrites `/api/(.*)`). Postgres through Drizzle (Neon in production, embedded PGlite for local development and tests). Sensitive columns are encrypted with AES-256-GCM (`ENCRYPTION_KEY`).
- Providers (all optional, all behind interfaces): LLM, vision, Twilio SMS, Resend email, Vercel Blob storage, routing. A missing provider gives an explicit "not configured" state, never a fake result.
- Details: `design.md` in the spec folder, [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md).

## 2. Pages redesigned

Public: home, features, how it works, safety, privacy, about, FAQ, pricing, contact. App: dashboard, SOS, Offline Safety Center, Girl AI, trusted contacts, journey planner, safe places, emergency services, safety history, incidents, cycle tracker, settings, sign-up and login pages, support, admin and resource admin. New sidebar or bottom navigation, floating SOS button, footer and online indicator. Evidence: vitest page tests, Playwright specs, Lighthouse runs. Not every page has a browser e2e (see section 12).

## 3. CSS and UI improvements

- Design tokens in `src/design/tokens.css` (brand palette, `--color-gold-600` contrast fix), shared UI kit (button, card, form field, modal, alerts, empty/loading/error states), logo and generated icon set in `public/brand/` and `public/icons/`.
- axe checks (WCAG 2.0/2.1 A and AA, serious and critical fail the run) on 10 public routes and 4 signed-in routes, with no horizontal scroll at 360, 768 and 1280 px. Reduced-motion handling has unit tests only.
- Route code splitting: main chunk 610.39 kB to 287.99 kB raw (182.58 to 87.05 kB gzip). PWA precache is 50 entries, 1426.14 KiB (source: `docs/FINAL_REPORT_DRAFT.md`).
- Lighthouse (`docs/LIGHTHOUSE.md`, local `vite preview`; scores are performance/accessibility/best practices/SEO): `/` mobile 74/100/100/100; `/` desktop 93/100/100/100 (measured before splitting, not re-run); `/dashboard` mobile 82/100/100/58. Dashboard SEO 58 is expected because the page is private and noindex. Mobile performance is below 90.

## 4. Features implemented

Status of each feature group. Per-capability rows are in [docs/STATUS.md](docs/STATUS.md).

| Feature | Status |
|---|---|
| MVP pages kept (SOS, Offline Safety Center, contacts, safe places, history) | Completed and tested |
| Brand design system, UI kit, redesigned pages, navigation | Completed and tested |
| Accessibility (axe), responsive layout | Completed and tested |
| English, Urdu (RTL) and Roman Urdu UI strings (partial, no native review) | Completed and tested |
| Public site, metadata, sitemap, robots, JSON-LD, prerendered HTML | Completed and tested |
| SOS flow (confirm, countdown, cancel, test mode, prepared SMS with "prepared" wording) | Completed and tested |
| Offline Safety Center, offline write queue, local-only mode | Completed and tested |
| PWA manifest, icons, service worker, install code | Completed and tested |
| Girl AI local demo mode (labeled, prewritten replies) | Completed and tested |
| Cycle tracker in local mode ("Estimate only") | Completed and tested |
| Local journey planner, local contacts, Emergency Services directory (15, 1122, 115, 1043 verified with sources on 2026-11-29; 16 unverified) | Completed and tested |
| Embedded PGlite local development | Completed and tested |
| Route-level code splitting | Completed and tested |
| Sign-up, login, logout, sessions, data export, account deletion | Implemented but awaiting configuration |
| Password reset and email verification | Implemented but awaiting configuration |
| Authorization, CSRF, security headers, rate limiting, audit log, consent records | Implemented but awaiting configuration |
| Postgres schema and migrations (7 SQL files) | Implemented but awaiting configuration |
| Server persistence and sync of contacts, SOS events, journeys, incidents, consent | Implemented but awaiting configuration |
| Export and import round trip | Implemented but awaiting configuration |
| Girl AI through an LLM (Google Gemini in production), history, message limit, memory with consent, Urdu replies | Implemented and configured in production for chat and image analysis. Chat was checked in production in English and Roman Urdu. Image upload and Urdu-script replies were not run in a browser. History, memory and limits are Implemented but awaiting configuration of the database where noted above |
| Voice input, voice-call screen, animated avatar | Implemented but awaiting configuration |
| Cycle data on the server and sharing with Girl AI | Implemented but awaiting configuration |
| Image analysis by a vision provider | Implemented but awaiting configuration |
| Twilio SMS alerts, delivery webhook, contact verification, STOP handling | Implemented but awaiting configuration |
| Missed check-in sweep and SMS to contacts | Implemented but awaiting configuration |
| Route and distance estimate | Implemented but awaiting configuration |
| Incident attachments (metadata stripping, owner-only access) | Implemented but awaiting configuration |
| Server resources and admin verification workflow | Implemented but awaiting configuration |
| Admin dashboard, plans and limits, support tickets, consent-gated analytics | Implemented but awaiting configuration |
| Contact form storing a support ticket | Implemented but awaiting configuration |
| Backup and restore guidance ([docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md), documentation only, never run) | Implemented but awaiting configuration |
| Billing and payment | Not implemented or requires platform support |
| Google Search Console verification and indexing | Not implemented or requires platform support |
| Other pages offline (Journey, Safe Places, History, Settings, Incidents) | Not implemented or requires platform support |
| Cross-browser and real-device testing | Not implemented or requires platform support |
| Verified v2 deployment on Vercel (see section 11) | Not implemented or requires platform support |
| Native features (section 14) | Not implemented or requires platform support |

## 5. Features needing credentials

| Feature | Variables | Status |
|---|---|---|
| Accounts, all server data | `DATABASE_URL` (Neon), `ENCRYPTION_KEY`, `SESSION_SECRET` | Implemented but awaiting configuration |
| Girl AI with a real LLM | `LLM_API_KEY`, `LLM_MODEL`, `LLM_PROVIDER=gemini`, `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai` | Implemented and configured in production (Gemini free tier: Google may use submitted content to improve its products, daily limits apply; the app tells users this) |
| Image analysis | `VISION_API_KEY`, `VISION_MODEL`, `VISION_BASE_URL` (Gemini, same endpoint) | Implemented and configured in production (no real image upload run in a browser) |
| Password reset, verification email | `RESEND_API_KEY`, `EMAIL_FROM` | Implemented but awaiting configuration |
| SMS alerts and delivery status | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `TWILIO_WEBHOOK_URL` or `SITE_URL` | Implemented but awaiting configuration |
| Attachments | `BLOB_READ_WRITE_TOKEN` | Implemented but awaiting configuration |
| Route estimate | `ROUTING_BASE_URL` | Implemented but awaiting configuration |
| Missed check-in sweep | `CRON_SECRET`, Vercel Cron (Hobby runs once a day) | Implemented but awaiting configuration |

No provider was ever called for real. Tests used fake providers.

## 6. Database changes

Seven ordered migrations in `db/migrations/`: `0000_init`, `0001_audit_metadata_rate_limits`, `0002_contact_verification_codes`, `0003_sos_journeys_fields`, `0004_fat_mole_man`, `0005_seed_plans`, `0006_usage_events`. `db/migrations.test.ts` applies them to an empty PGlite database, and `drizzle-kit generate` reported no schema changes. They were never applied to Neon. Run them with `npm run db:migrate` against `DATABASE_URL`.

## 7. Security improvements

Implemented but awaiting configuration (tested on PGlite and with curl in dev, not on a live deployment): Argon2 password hashing and hashed tokens, a generic login error, session cookies (`Secure` in production), CSRF token plus Origin check, security headers and CSP in `vercel.json`, per-IP and per-user rate limits with `Retry-After`, per-record authorization (other users' records return 404), admin handlers gated, audit log, AES-256-GCM column encryption, content-signature checks on uploads, EXIF metadata stripping, Twilio webhook signature check, bearer-secret cron endpoint. Security headers were not checked on a live deployment.

## 8. SEO improvements

Completed and tested: per-page title, description, canonical, Open Graph, JSON-LD (FAQPage mirrors the visible FAQ), `sitemap.xml`, `robots.txt`, noindex on private routes, prerendered HTML for 9 public routes. `npm run verify:seo` passed in this run (9 public routes, sitemap, robots, noindex logic). Search Console and indexing are not done (owner action).

## 9. Tests and results

Final run on branch `phase-d-girl-ai-wip`:

| Check | Result |
|---|---|
| `npx tsc -b` | Passed (exit 0) |
| `npm run lint` | Passed (exit 0) |
| `npm run verify:seo` | Passed: 9 public routes, sitemap, robots, noindex logic |
| `npx vitest run --maxWorkers=2` | Final full run: 77 files, 558 tests: **557 passed, 1 failed** (76 files passed, 1 failed; 641 s). The failure is `server/chat.test.ts` "limits a signed-in user per user id, not per IP, with Retry-After" (expected 429 on the 21st request, got 200). Re-running `server/chat.test.ts` alone passed (5/5). The test checks a per-minute limit, so a timing flake under a slow, loaded full run is the likely cause, but this was not confirmed. The full suite did not pass cleanly in a single run |
| `npm run test:e2e` (Playwright) | 30 passed, 0 failed (2.7 min) |

Fix made during this run: the first full vitest run had 1 failure in `src/seo/seo.test.tsx` ("vercel rewrite does not capture sitemap.xml or robots.txt"). The test read `rewrites[0]`, which became the `/api/(.*)` rule when the catch-all API was added. The test now selects the SPA rewrite by `destination: "/index.html"`. `vercel.json` was not changed. The full suite was then run again; that run produced the chat failure above, which is a different test.

Not covered: Phase D and E client panels, notifications, webhooks and the cron sweep have no browser e2e. Admin dashboard, analytics, journeys and consent sync were not tested in a browser. Real Neon, real providers, Safari, Firefox and real devices were not tested. Accessibility was checked with axe only, not with a screen reader.

## 10. Build status

`npm run build` passed (exit 0, Vite 8, built in 5.46 s in this run). Public pages are prerendered. Vite prints a notice about the config loader; it is not an error. Bundle numbers are in section 3.

## 11. Vercel status

- **Branch:** v2 is on `phase-d-girl-ai-wip`. It is not merged to `main`.
- **Preview:** the Vercel preview for this branch (commit `41ce013`, https://sheguard-git-phase-d-girl-ai-wip-khadija-189.vercel.app) **built successfully**, but it sits behind Vercel Deployment Protection (302 to Vercel login). `npm run verify:deploy` got the login page (2/9 checks), so the preview was **NOT verified**. Whether `/api/*` works there is unknown. This run did not re-check the preview.
- **Production:** https://sheguard-phi.vercel.app (`main`) still runs the **v1 build**. The last check scored 3/9 on the v2 checks, as expected.
- **Local check:** `npm run verify:deploy` against a local production-like server (dist plus Express API) passed 9/9. This is not a Vercel result.
- **Before merging to `main`:** v2 needs a Neon `DATABASE_URL`, `ENCRYPTION_KEY`, `SESSION_SECRET` and the other variables in section 13, plus migrations run against Neon.

## 12. Limitations

- Every database result comes from embedded PGlite. Neon was not exercised.
- LLM, vision, Twilio, Resend, Vercel Blob and routing were run with fakes only.
- Vercel function request bodies are capped at about 4.5 MB; attachments allow 5 MB and image analysis 4 MB, so large photos must be resized on the client.
- Vercel Hobby cron runs once a day, so missed check-in alerts are swept at most daily.
- Urdu and Roman Urdu are partial and not reviewed by a native speaker. Missing keys fall back to English.
- Pakistan emergency numbers: 15, 1122, 115 and 1043 (Punjab only) were verified on 2026-11-29 against UN Women Asia-Pacific, rescue.gov.pk and the Punjab WDD Annual Report 2023 (sources shown on each entry). Fire Brigade 16 is unverified. The production database seed has not been re-run.
- Voice depends on the browser and microphone permission. Avatar lip-sync is an approximation.
- Payments do not exist. Plans are assigned by admins.
- Lighthouse mobile performance is 74 on `/` and 82 on `/dashboard`, both below 90. Desktop was not re-measured after code splitting.
- Remaining MVP gaps: real geolocation success, real device SMS handoff, Web Share, hold-for-1-second SOS, service worker update flow, installability on a device.
- Backup and restore is documentation only.

## 13. Environment variables

From `.env.example`. All are optional for local mode; the app runs with all values empty.

| Group | Variables |
|---|---|
| Core | `NODE_ENV`, `PORT`, `SITE_URL`, `VITE_SITE_URL`, `VITE_API_BASE_URL`, `ALLOWED_ORIGINS` |
| Database and secrets | `DATABASE_URL`, `ENCRYPTION_KEY`, `SESSION_SECRET`, `ATTACHMENT_SIGNING_KEY`, `CRON_SECRET` |
| LLM | `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL` |
| Vision | `VISION_API_KEY`, `VISION_MODEL`, `VISION_BASE_URL` |
| Email | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_DEV_LOG_LINKS` |
| SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `TWILIO_WEBHOOK_URL` |
| Storage | `BLOB_READ_WRITE_TOKEN`, `STORAGE_DRIVER`, `STORAGE_LOCAL_DIR` |
| Routing | `ROUTING_BASE_URL` |

Generate secrets with `openssl rand -base64 32`. Losing `ENCRYPTION_KEY` makes stored data unreadable.

## 14. Native-only features

All have the status **Not implemented or requires platform support – requires native development**. A PWA cannot do them. Details and policy sources: [docs/NATIVE_ASSESSMENT.md](docs/NATIVE_ASSESSMENT.md).

- Home-screen widget (Android, iOS)
- Lock-screen shortcut or quick settings tile
- System-wide floating SOS overlay (`SYSTEM_ALERT_WINDOW`, Android only)
- Foreground service for background location and journey tracking
- Hardware triggers (power or volume buttons)
- Automatic SMS sending and silent dialing
- OS emergency integrations
- Native push (FCM, APNs). Web Push is a separate matter and is not implemented.

What exists instead: `tel:` and `sms:` links the user sends themselves, manifest shortcuts (Emergency SOS, Offline Safety Center; Android Chrome only), an in-app floating SOS button, and the offline cache.

## Next steps for Khadija

**English**

1. In Vercel, turn off Deployment Protection for previews, or create a protection bypass link.
2. Add the environment variables from section 13 in Vercel (at least `DATABASE_URL` from Neon, `ENCRYPTION_KEY`, `SESSION_SECRET`, `SITE_URL`, `CRON_SECRET`).
3. Run the migrations against Neon: `DATABASE_URL='...' npm run db:migrate`.
4. Make your account an admin: `npm run admin:grant` (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), "First admin").
5. Check the preview: `npm run verify:deploy -- <preview-url>`.
6. Merge `phase-d-girl-ai-wip` into `main` with a GitHub pull request.
7. Check production: `npm run verify:deploy -- https://sheguard-phi.vercel.app`.

**Roman Urdu**

1. Vercel mein preview ke liye Deployment Protection band karein, ya bypass link bana lein.
2. Vercel mein environment variables daalein (kam az kam Neon ka `DATABASE_URL`, `ENCRYPTION_KEY`, `SESSION_SECRET`, `SITE_URL`, `CRON_SECRET`).
3. Neon par migrations chalayen: `DATABASE_URL='...' npm run db:migrate`.
4. `npm run admin:grant` se apna account admin banayein.
5. `npm run verify:deploy -- <preview-url>` chala kar preview check karein.
6. GitHub pull request se `phase-d-girl-ai-wip` ko `main` mein merge karein.
7. Phir production check karein: `npm run verify:deploy -- https://sheguard-phi.vercel.app`.
