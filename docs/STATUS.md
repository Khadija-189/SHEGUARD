# SHEGUARD v2 capability status

This file assigns one honesty status to every v2 capability in `.kiro/specs/sheguard-v2-platform/requirements.md` (Requirement 1.7). Evidence comes from `TESTING_REPORT.md`, `docs/LIGHTHOUSE.md` and `API_DOCUMENTATION.md`. Nothing here is a result that was not recorded there.

## Status definitions

| Status | Meaning |
|---|---|
| **Completed and tested** | Works without any external provider and a test run is recorded in `TESTING_REPORT.md` (the kind of run is named in the Evidence column). |
| **Implemented and configured in production** | The code has tests and the provider is configured on the production deployment. Only the checks named in the Evidence column were run against the real provider. Quality of replies from a real model is not guaranteed. |
| **Implemented but awaiting configuration** | The code exists and has tests, but it needs a provider or production setting that is not set (LLM, vision, Twilio, Resend, Vercel Blob, Neon in production, routing, Vercel Cron). Tests use fakes or an embedded database, not the real service. |
| **Not implemented or requires platform support** | Not built, or not possible in a web app. |

Final-report run (see `FINAL_REPORT.md` section 9): tsc, lint, build and verify:seo pass; full vitest 557 of 558 passed (1 timing-sensitive failure in `server/chat.test.ts`, passes alone); Playwright 30 passed. Earlier runs recorded in `TESTING_REPORT.md` (Phase G checkpoint): `npx tsc -b` and `npm run lint` pass; `npm run build` passes; `npm run verify:seo` passes; `npx vitest run --maxWorkers=2` 76 files, 556 tests passed; `npm run test:e2e` (Playwright) 30 passed, 0 failed; `e2e/a11y.spec.ts` is part of that run. Phase B to F browser and database results used embedded PGlite, not Neon.

Abbreviations: "vitest" = unit, component or server integration tests in the full suite above. "e2e" = Playwright specs in `e2e/` (`auth`, `sos`, `girlAi`, `offline`, `responsive`, `a11y`).

## Requirement 1: Preservation and phased delivery

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| MVP pages and features retained | Completed and tested | Full vitest suite (556 tests) passes; e2e specs for SOS, Girl AI local mode and offline pass | None |
| Build and tests pass at each phase | Completed and tested | Build, tsc and vitest recorded for Phases B to G in `TESTING_REPORT.md`. Phase D and E checkpoints did not include browser e2e | None |
| Vercel preview or production deployment of v2 | Not implemented or requires platform support | No v2 deployment has been made or recorded; no live URL checks were run | Requires owner login to Vercel and GitHub; see Known limitations |

## Requirement 2 and 3: Brand, design system, UI kit

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Brand palette as design tokens, theme colors | Completed and tested | `src/design/tokens.css`; a11y e2e contrast checks pass after the `--color-gold-600` fix; vitest | None |
| Logo shown from `public/brand/sheguard-logo.png` | Completed and tested | The logo file is present in `public/brand/`; vitest component tests. No browser screenshot check of the logo is recorded in `TESTING_REPORT.md` | None |
| Favicon and PWA icon set generated from the logo | Completed and tested | Files exist in `public/icons/`. The icon script was not run in a recorded check, so only the presence of the output files is established | None |
| UI kit (button, card, form field, modal, alerts, states) | Completed and tested | vitest (for example `Modal.test.tsx`, regression test for the focus bug found in the Phase B e2e run) | None |
| Contrast, focus, ARIA (axe, WCAG 2.0/2.1 A and AA) | Completed and tested | `e2e/a11y.spec.ts`, 20 tests, on 10 public routes and signed-in `/dashboard`, `/sos`, `/girl-ai`, `/settings`. Only serious and critical violations fail the run. Not tested with a screen reader | None |
| No horizontal scroll at 360, 768, 1280 px | Completed and tested | `e2e/a11y.spec.ts` on the same routes. `e2e/responsive.spec.ts` checks 390 px | None |
| Reduced-motion handling | Completed and tested | vitest only (unit tests); no browser check with `prefers-reduced-motion` is recorded in `TESTING_REPORT.md` | None |

## Requirement 4: Page redesign and navigation

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Redesigned pages and sidebar or bottom navigation | Completed and tested | vitest (`App.test.tsx` and page tests); e2e on public and signed-in routes; Lighthouse in `docs/LIGHTHOUSE.md` | None |
| Floating SOS button, online indicator, footer | Completed and tested | Offline e2e (indicator); vitest | None |
| English, Urdu (RTL), Roman Urdu UI strings | Completed and tested | vitest. Translations are partial and not reviewed by a native speaker; see Known limitations. Urdu-script UI switch was not run end to end in a browser | None |

## Requirement 5 and 24: Public site and SEO

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Public pages (home, features, how it works, safety, privacy, about, FAQ, pricing, contact) | Completed and tested | Build prerenders 9 pages; vitest `seo.test.tsx`; a11y e2e on the pages | None |
| Metadata, canonical, Open Graph, sitemap, robots, noindex, JSON-LD | Completed and tested | `npm run verify:seo` passes: 9 public routes, sitemap, robots, noindex logic | None |
| Prerendered HTML with `h1` and content | Completed and tested | Phase G checkpoint: no "Loading…" in `dist/**/index.html`, `dist/pricing/index.html` has the `h1` | None |
| Contact form stores a support ticket | Implemented but awaiting configuration | vitest and server tests on PGlite. Needs `DATABASE_URL`; without it the page shows the contact email | `DATABASE_URL` (Neon) |
| Google Search Console / indexing | Not implemented or requires platform support | The site is not verified or indexed. README lists the owner steps | Owner action in Search Console |

## Requirement 6 and 7: Authentication, authorization, security

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Sign-up, login, logout, session cookie, data export, account deletion | Implemented but awaiting configuration | Phase B browser e2e (headless Chrome, PGlite) and `e2e/auth.spec.ts` pass. Real Postgres and Neon were never exercised | `DATABASE_URL`; production `NODE_ENV` for the `Secure` cookie |
| Password hashing, hashed tokens, generic login error | Implemented but awaiting configuration | vitest and Phase B e2e (wrong password shows the generic message), PGlite only | `DATABASE_URL` |
| Password reset and email verification | Implemented but awaiting configuration | vitest with a fake email provider. The UI states that it cannot confirm that a message was sent. No real email was sent | `RESEND_API_KEY`, `EMAIL_FROM` |
| Authorization (other users' records return 404, 401, 403 on admin) | Implemented but awaiting configuration | Server integration tests on PGlite; Phase C browser check with two users (404 on the other user's ids) | `DATABASE_URL` |
| CSRF (token plus Origin check) | Implemented but awaiting configuration | Phase B curl checks: 403 without token, 403 for a disallowed Origin, 200 with both | `ALLOWED_ORIGINS` |
| Security headers | Implemented but awaiting configuration | Phase B curl checks in dev; `Strict-Transport-Security` seen with `NODE_ENV=production`. Not checked on a live deployment | Deployment |
| Rate limiting (429 with `Retry-After`) | Implemented but awaiting configuration | vitest on PGlite. The sign-up limit (3 per hour per IP) was hit during e2e runs | `DATABASE_URL` |
| Audit log | Implemented but awaiting configuration | vitest on PGlite | `DATABASE_URL` |
| Consent records and consent page | Implemented but awaiting configuration | vitest and server tests. The Settings consent toggle was not tested in a browser | `DATABASE_URL` |

## Requirement 8 and 9: Backend, database, server-side data

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| `/api/health`, `/api/chat`, `/api/sync` contracts | Implemented but awaiting configuration | vitest and server tests. `/api/health` reports each service as configured or not, without secrets | See `.env.example` |
| Postgres schema and ordered migrations | Implemented but awaiting configuration | `db/migrations.test.ts` applies them to empty PGlite; `drizzle-kit generate` reports no schema changes. Not applied to Neon | `DATABASE_URL` (Neon) |
| Local development with embedded PGlite | Completed and tested | `npm run server:pglite` used in Phase B and C e2e. Details in `docs/LOCAL_DEV.md` | None |
| Local-only mode (IndexedDB) with persistent label | Completed and tested | Offline e2e (contact stored and shown offline); vitest | None |
| First sign-in import of local data | Implemented but awaiting configuration | Phase C browser run on PGlite: import modal appears, contact reaches the server | `DATABASE_URL` |
| Server persistence of contacts, SOS events, incidents | Implemented but awaiting configuration | Phase C browser run on PGlite (sync, offline queue and reconnect, user isolation). The pending state was shown to turn to synced only after a 2xx; the 500 in that test was injected in the browser | `DATABASE_URL` |
| Server persistence of journeys and consent | Implemented but awaiting configuration | Server and unit tests only. Journey creation and consent sync were NOT tested in a browser | `DATABASE_URL` |
| Export and import round trip | Implemented but awaiting configuration | Property test in `src/services/accountTransfer.test.ts` and `server/usersImport.test.ts`; the browser import was NOT tested. Imported consents are stored as revoked | `DATABASE_URL` |
| Offline write queue | Completed and tested | Phase C browser run (new contact stays pending offline, syncs on reconnect) and `syncService.test.ts`. The end-to-end sync needs a configured API, see rows above | None for the queue itself |
| Backup and restore guidance for the database | Implemented but awaiting configuration | `docs/BACKUP_RESTORE.md` (Neon point-in-time restore and branching, `pg_dump`/`pg_restore`, manual Blob export, user JSON export). Documentation only: no backup or restore was ever run or tested | Neon project with history, manual steps by the owner |

## Requirement 10 to 13: Girl AI

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Local demo mode, labeled, English and Roman Urdu | Completed and tested | `e2e/girlAi.spec.ts` and the original browser checks 20 to 22 | None |
| Chat through an LLM provider | Implemented and configured in production | Production uses Google Gemini through its OpenAI-compatible endpoint (`LLM_PROVIDER=gemini`, model `gemini-flash-lite-latest`). `/api/health` reports llm configured. `/api/chat` returned real replies in English and Roman Urdu, and the browser check is recorded in `TESTING_REPORT.md` under "v2 Real AI in production". vitest otherwise uses a fake provider. Free-tier key: Google may use submitted content to improve its products, and daily limits apply. The UI discloses this | `LLM_API_KEY`, `LLM_MODEL`, `LLM_PROVIDER`, `LLM_BASE_URL` (see `.env.example`) |
| Safety rules prompt, emergency and self-harm handling | Implemented and configured in production | Danger, abuse and self-harm messages are answered by built-in safety replies and are not sent to the model (vitest, plus the production browser check for a danger message). Behavior of the real model on other sensitive topics was not systematically tested | LLM settings |
| Conversation history, per-user message limit | Implemented but awaiting configuration | Server tests on PGlite | `DATABASE_URL`, LLM settings |
| Urdu-script replies | Implemented but awaiting configuration | Not run in a browser; real model replies not observed | LLM settings |
| Voice input and spoken replies | Implemented but awaiting configuration | `VoiceCallScreen.test.tsx` with a mocked speech API. No real microphone or speech synthesis run in a browser | None on the server; depends on the user's browser and microphone permission. Needs an LLM for non-local replies |
| Voice-call screen (mute, end, speaker, state) | Implemented but awaiting configuration | vitest component tests only. Not run in a real browser | As above |
| Animated avatar (SVG states, reduced motion static pose) | Implemented but awaiting configuration | Component tests only. No browser or frame-rate check recorded. Lip-sync is an approximation | None |
| AI memory with consent, view, edit, delete | Implemented but awaiting configuration | Server and component tests on PGlite; no browser e2e (Phase D e2e was not run) | `DATABASE_URL` |

## Requirement 14: Cycle tracker

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Records, validation, history, estimates, "Estimate only" label, health-professional prompt | Completed and tested | `CyclePage.test.tsx` and unit tests for the estimate logic in the full vitest suite (local mode, IndexedDB). No browser e2e | None |
| Server storage in Account_Mode and sharing with Girl AI | Implemented but awaiting configuration | Server tests on PGlite | `DATABASE_URL`, consents, LLM settings |

## Requirement 15: Image upload and understanding

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Image analysis by a vision provider | Implemented and configured in production | `VISION_*` points at Google Gemini (same endpoint and model). `/api/health` reports vision configured. vitest with a fake provider. A real image upload through the browser was not run. Without a provider the API returns `503 vision_not_configured` and never describes the image | `VISION_API_KEY`, `VISION_MODEL`, `VISION_BASE_URL` |
| Validation by content signature, size limit (4 MB for this route) | Implemented but awaiting configuration | Server tests on PGlite | `DATABASE_URL`, vision settings |

## Requirement 16: SOS and provider alerts

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| SOS flow: confirm, countdown, cancel, location handling, prepared message | Completed and tested | Browser checks 14 to 19 in `TESTING_REPORT.md`; `e2e/sos.spec.ts` | None |
| Test mode makes no request, no `sms:` or `tel:` | Completed and tested | `e2e/sos.spec.ts` (no notify, sms, tel or third-party requests) and Phase C browser check (server event has `mode: "test"`, `not_attempted`) | None |
| Native SMS composer, wording "prepared" | Completed and tested | Chrome's reported `sms:` URL (check 19). Real device handoff and iOS `&body=` form were not tested | None |
| Automatic SOS alerts to trusted contacts (countdown completes in real mode, signed in, provider configured: app syncs the event and calls `POST /api/sos/:id/notify`; per-contact results shown; phone SMS app and Call 15 / 1122 kept as backup) | Implemented, awaiting SMS provider configuration | vitest (`src/services/sosService.test.ts`: notify exactly once in real mode, never in Test Mode, never when cancelled, never when unconfigured). Production has no `TWILIO_*`, so today the phone-SMS fallback runs: the SMS app opens pre-filled with all selected contacts and the user taps Send. Desktop browsers show "Open SHEGUARD on your phone" with copy and share. SHEGUARD never claims a message was sent | Twilio variables, contacts verified by code |
| SMS alerts through Twilio | Implemented but awaiting configuration | vitest with a fake provider. No real SMS was sent | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `DATABASE_URL` |
| Delivery status from Twilio webhook with signature check | Implemented but awaiting configuration | Webhook tests with fake signed requests. No real Twilio callback was received | Twilio variables, public webhook URL |
| SOS history on the server | Implemented but awaiting configuration | Phase C browser run on PGlite | `DATABASE_URL` |

## Requirement 17: Install and quick access

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| PWA manifest, icons, service worker | Completed and tested | Build precaches 50 entries (1426.14 KiB); `dist/sw.js` generated; offline browser checks 1 to 12 passed before v2, offline e2e passes after | None |
| Install button, install instructions, manifest shortcuts | Completed and tested | vitest for the install code. Installability ("Add to Home Screen") and the shortcuts were not tested on a device or in Lighthouse | None |
| Native Android widget, lock-screen shortcuts, `SYSTEM_ALERT_WINDOW`, foreground service, iOS equivalents | Not implemented or requires platform support | Requires native development. A web app cannot draw over other apps, show on the lock screen or run background location. The Native_Assessment document (Requirement 17.7) is `docs/NATIVE_ASSESSMENT.md` | Native development |

## Requirement 18: Journey and missed check-in

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Journey planner (local) | Completed and tested | `JourneyPlannerPage.test.tsx` and the existing MVP tests. Not covered by a browser e2e | None |
| Server journeys and check-ins | Implemented but awaiting configuration | Server tests on PGlite | `DATABASE_URL` |
| Missed check-in sweep (`GET /api/cron/check-ins`) | Implemented but awaiting configuration | Server tests with fakes. No real Vercel Cron run; Hobby runs once per day | `CRON_SECRET`, Vercel Cron or an external scheduler, `DATABASE_URL` |
| Missed check-in SMS to contacts | Implemented but awaiting configuration | Tests with fake SMS provider; real SMS not sent | Twilio variables |
| Route and distance estimate | Implemented but awaiting configuration | vitest with a fake routing provider. Not shown against a real service. Without a provider the UI says "Not configured" and computes no route | `ROUTING_BASE_URL` |

## Requirement 19: Trusted contacts

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Contacts in local mode (add, list, validation) | Completed and tested | Offline browser checks 4 and 7; vitest | None |
| Server contacts, per-contact preferences, single primary | Implemented but awaiting configuration | Phase C browser run and server tests on PGlite | `DATABASE_URL` |
| Contact verification by code or link | Implemented but awaiting configuration | Tests with fake SMS and email providers. Contacts show as "unverified" without providers | Twilio or Resend variables |
| STOP reply disables notifications | Implemented but awaiting configuration | Webhook tests with fakes | Twilio inbound webhook |

## Requirement 20: Resource finder

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Emergency Services directory, search, filter, unverified labels, offline cache | Completed and tested | `EmergencyServicesPage.test.tsx`; offline e2e covers the safety center, not this page offline | None |
| Server resources and admin verification workflow with audit | Implemented but awaiting configuration | Server tests on PGlite | `DATABASE_URL`, an admin user |

Verified on 2026-11-29 against public sources: Police 15 and Edhi Ambulance 115 ([UN Women Asia-Pacific](https://asiapacific.unwomen.org/en/countries/pakistan/evaw-pakistan/emergency-contacts)), Rescue 1122 ([rescue.gov.pk](https://www.rescue.gov.pk/) and the UN Women page), Punjab Women Helpline 1043, Punjab only ([Punjab WDD Annual Report 2023](https://wdd.punjab.gov.pk/system/files/annual%20report%202023%20dated%2006-06-2024(1)%20-%20Copy.pdf)). Fire Brigade 16 stays unverified (no authoritative source found). Edhi is an NGO. Coverage differs by city and district.

## Requirement 21: Incidents and attachments

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Incident records (text), local and synced | Implemented but awaiting configuration | Phase C browser run: incident created in the UI reached the server (PGlite) | `DATABASE_URL` for the server copy |
| Image attachments, metadata stripping, owner-only access | Implemented but awaiting configuration | vitest with the local storage driver. The Vercel Blob driver was not run against the live API | `BLOB_READ_WRITE_TOKEN` |
| Personal record export | Implemented but awaiting configuration | Server tests on PGlite | `DATABASE_URL` |

## Requirement 22: Offline safety mode

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Offline safety center, instructions, cached contacts, offline banner | Completed and tested | `e2e/offline.spec.ts` and browser checks 1 to 12 (including the server really stopped) | None |
| Service worker does not cache user-data API responses | Completed and tested | Service worker configuration and vitest only; no browser assertion on cached `/api/*` responses is recorded | None |
| Other pages offline (Journey, Safe Places, History, Settings, Incidents) | Not implemented or requires platform support | Listed as NOT TESTED in `TESTING_REPORT.md`; not verified, so no claim is made | None |

## Requirement 23: Admin, plans, analytics

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Admin dashboard (users, resources, flags, plans, tickets, analytics, health) | Implemented but awaiting configuration | `AdminPage.test.tsx` and server tests on PGlite. Every admin handler is gated (checked by reading the code). Not tested in a browser; 403 on a running preview not checked | `DATABASE_URL`, one admin user (CLI helper `api/_lib/admin/grant.ts`) |
| Plans (Free, Premium, Organization) and server-side limits | Implemented but awaiting configuration | Server tests on PGlite | `DATABASE_URL` |
| Billing and payment | Not implemented or requires platform support | Labeled "Planned – not implemented". No payment provider exists; admins assign plans | A billing provider |
| Support tickets | Implemented but awaiting configuration | `SupportPage` and server tests | `DATABASE_URL` |
| Analytics only with consent, aggregates only | Implemented but awaiting configuration | Server and unit tests | `DATABASE_URL` |

## Requirement 25 to 27: Performance, accessibility, report, deployment, testing

| Capability | Status | Evidence | Config needed |
|---|---|---|---|
| Route-level code splitting | Completed and tested | Main chunk 610.39 kB to 287.99 kB raw (182.58 to 87.05 kB gzip); the full suite and e2e pass after the change | None |
| Lighthouse | Completed and tested | `docs/LIGHTHOUSE.md`, local `vite preview`: `/` mobile 74/100/100/100, `/` desktop 93/100/100/100 (before splitting), `/dashboard` mobile 82/100/100/58. Desktop not re-run after splitting. `/dashboard` SEO 58 is expected (private, noindex). Mobile performance is below 90 | None |
| Lint, type checking, unit and integration tests | Completed and tested | `npm run lint`, `npx tsc -b`, 556 vitest tests | None |
| Playwright e2e | Completed and tested | 30 passed, 0 failed. Covers sign-up, login, logout, SOS test mode, Girl AI local mode, offline, responsive, a11y | None |
| Cross-browser, real devices | Not implemented or requires platform support | Only headless Chrome was used; Safari, Firefox and real Android or iOS were not tested | Devices |
| Production deployment and live URL checks | Not implemented or requires platform support | Not done for v2 | Vercel and GitHub login by the owner |

## Known limitations

- **No production deployment of v2.** The live site `https://sheguard-phi.vercel.app` has not been updated and checked with v2. No live URL check (`/api/health`, sitemap, robots, manifest) has been run.
- **Neon and real Postgres not exercised.** Every database result in `TESTING_REPORT.md` comes from embedded PGlite. Differences between PGlite and Neon (connection handling, serverless drivers) have not been tested.
- **Providers never run against the real service.** LLM, vision, Twilio SMS and status webhooks, Resend email, Vercel Blob and the routing service were exercised with fakes or test doubles only.
- **Vercel Blob API headers not verified against the live API.** The storage driver follows the documented REST API, but no request has reached Vercel Blob.
- **Request body limit.** Vercel serverless functions cap request bodies at about 4.5 MB. Attachments allow up to 5 MB by requirement, and image analysis is limited to 4 MB, so large photos must be resized on the client.
- **Hobby cron runs once a day.** Missed check-in alerts are swept at most daily on the Vercel Hobby plan. Real-time alerts need the Pro plan or an external scheduler calling `GET /api/cron/check-ins` with `Authorization: Bearer $CRON_SECRET`.
- **Urdu and Roman Urdu are partial.** Missing keys fall back to English. No native speaker has reviewed the translations. The Urdu-script UI and Urdu-script Girl AI replies were not run end to end in a browser.
- **Only four Pakistan emergency numbers are verified.** 15, 1122, 115 and 1043 (Punjab) were checked on 2026-11-29 against the sources listed in the Emergency Services section; they show `tel:` links. Fire Brigade 16 is unverified and shows the unverified label. Existing browsers refresh unedited seed rows via `sheguard.servicesSeedVersion`; the server seed (`npm run seed`) upgrades never-verified rows idempotently (verifier note `seed verification by maintainer`). The production seed has not been re-run from this environment.
- **Voice depends on the browser.** Recognition and synthesis need browser support and microphone permission, and voice input may be processed by the browser vendor's speech service. A female voice is used only when the device offers one. Phase D browser e2e was not run.
- **Avatar lip-sync is an approximation.** It is state-based or text-derived, not true phoneme-level sync.
- **Phase D and E have no browser e2e.** Girl AI client panels, notifications, webhooks and the cron sweep were tested with vitest and fakes.
- **Admin dashboard and analytics were not tested in a browser.**
- **Payments do not exist.** Premium and Organization plans are assigned by admins only.
- **Native features are out of scope for a PWA** (see Requirement 17 above). The floating SOS button works only inside the app.
- **Test coverage gaps from the MVP report that remain.** Real geolocation success, real device SMS handoff, Web Share, hold-for-1-second SOS, service worker update flow, and installability on a device.
- **Accessibility was checked with axe only.** No screen-reader test. Lighthouse mobile performance on `/` is 74 and on `/dashboard` 82.
- **Test-run caveat.** The Phase E full suite was not re-run after the property-test generator fix; the Phase G full run (556 tests) passed.
