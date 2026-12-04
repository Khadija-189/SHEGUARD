# SHEGUARD Testing Report (Task 35.2)

Run on macOS with installed Google Chrome (headless), driven by a temporary `puppeteer-core` script and CDP. The script and the dependency were removed afterwards. `puppeteer-core` was installed with `--no-save`, so `package.json` and `package-lock.json` never listed it.

## Automated

| Check | Result | Evidence |
|---|---|---|
| `npm run build` (`tsc -b && vite build`) | PASS | Exit 0. 2240 modules transformed. PWA generateSW precached 13 entries (463.02 KiB), producing `dist/sw.js`. |
| `npm test` (`vitest run`) | PASS | 14 test files passed, 64 tests passed, 0 failed. Duration 64.17s. |

## Real browser offline verification (`vite preview` on :4173, Chrome, viewport 390x844 mobile)

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Service worker activates after online load | PASS | `reg.active.state = "activated"`, scope `http://localhost:4173/`, cache `workbox-precache-v2-...` present |
| 2 | Page is controlled by the SW after one reload | PASS | `navigator.serviceWorker.controller` is set |
| 3 | Indicator shows "Online" while online | PASS | status elements: `["Online"]` |
| 4 | Add trusted contact via the UI form | PASS | "Test Sister" / +923001234567 appears in the list |
| 5 | Emulated offline (`Network.emulateNetworkConditions offline:true`) sets `navigator.onLine=false` | PASS | `onLine=false` |
| 6 | Reload while offline: app shell loads | PASS | title "SHEGUARD", React root rendered at `/contacts` |
| 7 | Contact still appears offline (IndexedDB) | PASS | "Test Sister" in page text |
| 8 | Indicator shows "Offline" | PASS | status elements: `["Offline"]` |
| 9 | `/safety-center` loads offline via full navigation, with instructions | PASS | Instruction list ("move to a safer, well-lit place...") and "You are offline..." notice rendered. Saved contact listed. |
| 10 | Stronger offline: preview server really stopped (emulation still on), then navigate `/contacts` and `/safety-center` | PASS | Node `fetch` to the server failed. Shell, contact, "Offline" indicator and instructions all rendered from the SW cache. |
| 11 | Back online: indicator recovers without reload | PASS | `onLine=true`, status elements `["Online"]` |
| 12 | `/safety-center` notice switches back to "You are online..." | PASS | text observed |

## 390px mobile flows

| # | Check | Result | Evidence |
|---|---|---|---|
| 13 | No horizontal scroll at 390px on `/sos` | **FAIL** | `scrollWidth=398` vs `clientWidth=390`. A debug pass found the same 8px overflow on `/`, `/dashboard`, `/contacts`, `/settings`, `/safety-center`, `/history`, `/journey`, `/emergency-services`, `/girl-ai`. The element is the header menu button (`NavBar.tsx` line 26, `h-10 w-10 ... lg:hidden`), whose right edge is at 398px. Left unfixed (task 35.3). |
| 14 | SOS test mode: banner shown | PASS | "TEST MODE – nothing is sent" |
| 15 | SOS: double-tap starts countdown and it ticks | PASS | countdown 5, then 3 after 2.2s |
| 16 | SOS: Cancel during countdown | PASS | "Cancelled. No message was prepared." |
| 17 | SOS test mode full run | PASS | "Test record saved on this device. No SMS, share or call was opened." "Prepare SMS" disabled and the test-mode note shown. |
| 18 | Location denied (CDP `Browser.setPermission` geolocation=denied, test mode off, 3s countdown) | PASS | "Location unavailable. The message will be prepared without coordinates." Message reads "...location is: location unavailable. ..." |
| 19 | SMS link format on Prepare SMS | PASS | Chrome reported navigation to `sms:+923001234567?body=EMERGENCY%20ALERT%3A%20I%20may%20need%20assistance.%20My%20current%20location%20is%3A%20location%20unavailable.%20Please%20contact%20me%20or%20seek%20appropriate%20help.` (non-iOS `?body=` form, URL-encoded, matches `encodeURIComponent` of the prepared message) |
| 20 | Girl AI mode label | PASS | "Mode: Local demo mode (not a real AI model)" |
| 21 | Girl AI English message | PASS | Message about period cramps got a reply labelled "[Local demo mode (not a real AI model)]" with menstrual guidance |
| 22 | Girl AI Roman Urdu message | PASS | "mujhe bahut pareshan hoon aur kuch samajh nahin aa raha" got a reply labelled "... Local demo mode, asli AI nahin" in Roman Urdu |

## Observations and caveats

- Check 13 is a real layout defect and needs fixing in 35.3.
- Girl AI checks (20-22) ran in a fresh tab. In the tab that had just opened the `sms:` link, typing into `#girl-ai-input` did not register (the input value stayed empty). I did not investigate the cause. It may be a headless-Chrome side effect of the `sms:` navigation, so treat it as unexplained.
- The offline test used CDP network emulation (page-level) and then stopped the preview server. Both passed.
- The first attempt at check 10 did not actually stop the server (the `npx` child survived). I fixed the script and re-ran. The results above are from the corrected run.

## NOT TESTED

- Pending-record retention and sync on reconnect (sync queue). The sync flow was not exercised in the browser. `VITE_SYNC_ENDPOINT` was not configured. Only the vitest suite covers `syncService`.
- Backend proxy mode of Girl AI (`/api/chat` with a real LLM). Only local demo mode was run.
- Real geolocation success (granted permission with coordinates) was not run in the browser. Only the denied path was.
- Real device SMS app handoff, Web Share API, and iOS `&body=` separator on a real device. Only Chrome's reported navigation URL was checked.
- Urdu-script (`ur`) Girl AI reply, and the UI language switch end to end.
- Other pages in offline mode (Journey, Safe Places, History, Settings, Incident Documentation), and offline `Download resources` button behavior.
- Layout at 360px, 768px and 1280px, and other browsers (Safari, Firefox, real Android/iOS).
- Installability / "Add to Home Screen", Lighthouse, and accessibility audits with assistive tech.
- Hold-for-1-second SOS activation (only the double-tap path was used).
- Service worker update flow (new build replacing an old SW).

---

# Re-test after fixes (Task 35.3)

Same method: installed Chrome headless via `puppeteer-core`, installed in `/tmp` (outside the project, nothing added to `package.json`), against `vite preview` on :4173 after a fresh build.

## Fix applied

- **Check 13 (header overflow): fixed.** In `src/components/layout/NavBar.tsx` the brand name no longer shrinks (`shrink-0`). The language label and `<select>` can now shrink (`min-w-0`, `max-w-full`) and use `px-2` below the `sm` breakpoint (`px-3` from `sm` up). Before, the select kept its intrinsic width and pushed the menu button's right edge to 398px at 390px viewport.

## Results

| Check | Result | Evidence |
|---|---|---|
| `npm run build` | PASS | Exit 0, PWA precache 13 entries (463.41 KiB), `dist/sw.js` generated. |
| `npm test` (`vitest run`) | PASS | 14 files, 64 tests passed, 0 failed (73s). |
| No horizontal scroll at 360px on `/`, `/dashboard`, `/sos`, `/girl-ai`, `/contacts`, `/safety-center`, `/pricing` | PASS | `scrollWidth == innerWidth == 360` on all 7. Menu button right edge at 344px. |
| Same at 390px | PASS | `scrollWidth == innerWidth == 390` on all 7. Menu button right edge at 374px. |

Only the 7 listed routes were re-measured. The other pages that overflowed in the first pass (`/settings`, `/history`, `/journey`, `/emergency-services`) share the same header and were not re-measured. The button's right edge is now inside the viewport and the overflow came from the shared header, so they are very likely fixed, but this is not verified.

## Girl AI input after an `sms:` link

Reproduced, then narrowed down. Each case loaded `/girl-ai` in a new 390px tab, optionally clicked a programmatically created link, waited 1s, clicked `#girl-ai-input`, and typed "abc" with real CDP key events:

| Link clicked | Typed value |
|---|---|
| none | `abc` |
| `foo:bar` (unknown scheme) | `abc` |
| `sms:+923001234567?body=hi` | empty |
| `tel:+923001234567` | empty |

In the failing cases the input was not `disabled` or `readOnly`, was the `activeElement`, `document.hasFocus()` was true, and the page was still on `/girl-ai`. The same failure happens with `tel:`, which the app's Girl AI page does not involve, and not with an unknown scheme. This points to Chrome's handling of external-protocol links (`sms:`/`tel:`) in headless mode interfering with synthetic key input to that tab, not to an app defect. No app change was made. I did not find the exact Chrome mechanism, and I did not test it on a real device or headed Chrome, so "test artifact" is the most likely explanation, not a proven one. Fresh-tab Girl AI checks 20-22 stay valid.

## Other FAILs

None. All other checks in the first report were PASS. The "NOT TESTED" list above is unchanged, except that 360px layout is now tested for the 7 routes listed (768px and 1280px remain untested).

## v2 Phase B: backend, database and authentication
Run on macOS, Node 24, branch `phase-b-auth`. The database was embedded PGlite (`npm run server:pglite`). Real Postgres and Neon were not exercised in this run. Email delivery is not configured, so no email was sent.
### Automated checks
| Check | Result | Evidence |
|---|---|---|
| `npm install` | PASS | Completed, no errors. |
| `npm run build` (`tsc -b && vite build`, prerender) | PASS | Exit 0, 9 Public_Site pages prerendered. Run twice (before and after the fixes below). |
| `tsc -p server/tsconfig.json --noEmit` | PASS | No errors (also run after the fixes). |
| `tsc -p api/tsconfig.json --noEmit` | PASS | No errors (also run after the fixes). |
| Full `vitest run`, run 1 and 2 (before fixes) | PASS | 29 files, 183 tests passed, both runs. |
| Full `vitest run` (after fixes, adds `Modal.test.tsx`) | PASS | 30 files, 184 tests passed. |
| `drizzle-kit generate` after the schema change | PASS | "No schema changes, nothing to migrate". |
### Schema debt fixed
- `audit_logs.metadata jsonb` added. `api/_lib/audit.ts` now writes the allowlist-sanitized metadata there (null when empty); `result` holds only the result word. Tests updated (`api/_lib/session.test.ts`, `server/authReset.test.ts`).
- The hand-written `0001_rate_limits.sql` had no snapshot. It was replaced by one generated migration, `0001_audit_metadata_rate_limits.sql`, with `meta/0001_snapshot.json`. Databases that already applied the old `0001_rate_limits` migration are not supported; this branch had not been deployed anywhere.
### End-to-end auth flow (headless Google Chrome via puppeteer-core, built app + Express on PGlite)
The built `dist/` was served by a small static server that proxied `/api/*` to `npm run server:pglite` (same origin, as in production).
| Step | Result |
|---|---|
| Sign up with a new email, land on the dashboard | PASS |
| Account menu shows the signed-in email, "Account & privacy" and "Log out" | PASS |
| Settings > Account & privacy shows Download my data and Delete my account | PASS |
| Download my data: `GET /api/users/export` returns 200 with the export JSON | PASS (the browser download file itself was not inspected) |
| Delete with a wrong password: shows "That password is not correct", account kept | PASS |
| Log out, then log in with the right password | PASS |
| Log in with a wrong password: "Email or password is incorrect.", not signed in | PASS |
| Forgot password: shows the honest "cannot confirm that a message was sent" message | PASS |
| Delete with the right password: signed out, then login fails | PASS |
### Defects found by the e2e run and fixed
1. `npm run server:pglite` failed on a fresh checkout (every API call returned `500 internal_error`) because PGlite does not create parent directories for `./.data/pglite`. `db/index.ts` now creates them.
2. `Modal` re-focused its close button on every re-render, because the effect depended on the inline `onClose` callback. Typing in the delete-account password field kept only the first character, so deleting an account with the right password was impossible. `Modal.tsx` now keeps `onClose` in a ref. Regression test `src/components/ui/Modal.test.tsx` fails on the old code ("expected 'a' to be 'abcdef'") and passes now.
3. The delete-account password was kept in state after cancelling the dialog. It is now cleared.
Two earlier script failures were test-script mistakes, not app defects: another `vite preview` already held port 4173, and the Settings page has other password inputs (PIN fields), so the script typed into the wrong one. The signup route's rate limit (429) also stopped repeated runs against one database, which is expected.
### Security sanity review
| Check | Result |
|---|---|
| Tracked files containing secrets | PASS: only `.env.example` and `server/.env.example` are tracked; `.env`, `server/.env` and `.data/` are git-ignored. A regex scan for API-key, private-key and credentialed non-localhost database URL patterns in tracked and new files found nothing. |
| Response headers (curl, dev) | PASS: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` on auth routes. |
| `Strict-Transport-Security` | PASS with `NODE_ENV=production` (`max-age=63072000; includeSubDomains`); absent in dev by design. |
| Session cookie | `sg_session`: `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`. `Secure` is added only when `NODE_ENV=production`; the production `Secure` flag was verified in code (`api/_lib/session.ts`) and unit tests, not on a live HTTPS deployment. |
| CSRF | PASS: login POST without `x-csrf-token` returns 403; with the token and an allowed Origin returns 200; a disallowed Origin (`http://evil.example`) returns 403. |
### Not tested in this phase
Real Postgres or Neon, a deployed Vercel preview, real email delivery (Resend), Safari/Firefox, and the file saved by the browser download.

## v2 Phase C: server-side contacts, SOS, journeys, incidents, resources, consent
### Automated checks
| Check | Result |
|---|---|
| `npm install`, `npm run build` (`tsc -b` + vite build + prerender) | PASS |
| `tsc -p server/tsconfig.json --noEmit`, `tsc -p api/tsconfig.json --noEmit` | PASS |
| Full `vitest run`, run twice | PASS both times: 41 files, 294 tests (about 6 to 7 minutes each; the PGlite files dominate) |
| `npx drizzle-kit generate` | "No schema changes, nothing to migrate" (snapshots 0000 to 0003 match `db/schema.ts`) |

Test stability: `db/migrations.test.ts` ("rolls back everything when a migration statement fails") had timed out under load. `vite.config.ts` now sets `testTimeout` and `hookTimeout` to 90 s and `maxWorkers: 4`. Both full runs passed with no timeouts.

### Defects found and fixed in this checkpoint
1. Privacy: importing an export file restored consent records as recorded, so a file could switch `ai_memory`, `location_sharing` and other purposes on. `api/_lib/users/import.ts` now stores every imported consent as `revoked` (purpose, policy version and date kept); the user must grant each purpose again. `docs/EXPORT_FORMAT.md` and `API_DOCUMENTATION.md` updated; new test in `server/usersImport.test.ts`; the round-trip property test compares consent with state normalised to `revoked`.
2. Sync: a record queued while a sync pass was already running (for example right after the first-sign-in import) waited for the 60 s timer, and a pass that was already running swallowed the "force + check sign-in" request made on page load, so after a reload the panel said "local only" and a new SOS record was not sent. `processQueue` now re-runs once after the current pass when it is called during one, keeping `force`. Regression test added to `src/services/syncService.test.ts`.
3. Sync queue order: queue records created in the same millisecond could be sent in random order (the "syncs incidents and consent changes" test depended on it). `enqueue` now uses strictly increasing timestamps.
### End-to-end in headless Google Chrome (puppeteer-core, system Chrome, built `dist/` + Express on PGlite)
Setup: a small Node script in /tmp served `dist/` and proxied `/api/*` to the Express server on one origin. The server was started with the same PGlite mode as `npm run server:pglite` but with a throwaway data directory in /tmp (so `.data/` stayed untouched), a generated `ENCRYPTION_KEY` and `ALLOWED_ORIGINS=http://localhost:8080`. Server-side checks used `fetch` with the session cookie inside the page.

| Scenario | Result |
|---|---|
| Sign up, land on dashboard | PASS |
| First sign-in import modal appears when local contacts existed before sign-in; clicking Import sends them (contact visible via `GET /api/contacts`) | PASS |
| Contact added while signed in appears server-side | PASS |
| Sync panel shows "synced (backend acknowledged)" only after a 2xx: with the page answering `POST /api/contacts` with a simulated 500 the record stayed "pending", after the simulated failure was lifted and "Sync now" was pressed it showed synced and existed server-side | PASS (the 500 was injected in the browser, not produced by the real server) |
| SOS TEST run (Test_Mode on): server event has `mode: "test"`, `deliveryStatus: "not_attempted"`, empty `deliveries`, no contact ids | PASS (no geolocation was granted, so the location-unavailable path was used) |
| Incident created in the UI syncs (`GET /api/incidents` lists it) | PASS |
| Offline (CDP `offlineConditions`): new contact stays "pending" and is not on the server | PASS |
| Back online: the pending contact syncs automatically | PASS |
| User B (separate browser context): empty lists; `GET /api/contacts/:id`, `/api/sos/:id`, `/api/incidents/:id` for user A's ids return 404 | PASS |
| Journey created in the UI syncs | NOT TESTED in the browser (covered by server and unit tests only) |
| Consent toggle in Settings syncs | NOT TESTED in the browser |
| Import of an export file in the browser | NOT TESTED in the browser (covered by `server/usersImport.test.ts`) |
| Browser console errors during the runs | None (`pageerror` list empty) |

### Not tested in Phase C
Real Postgres or Neon, a deployed preview, a real SMS or push provider, geolocation with permission granted, Safari and Firefox.

## v2 Phase D (Girl AI client panels) checkpoint

Run on branch phase-d-girl-ai-wip:
- `npx tsc -b`: no errors.
- `npm run build`: succeeded.
- `npx vitest run --maxWorkers=2` (full suite): 60 test files passed, 433 tests passed, 0 failed.

Browser e2e for Phase D was NOT run in this checkpoint.

## v2 Phase E (SMS provider, delivery-status webhook, missed check-in sweep, routing)
Run on branch phase-d-girl-ai-wip:
- `npx tsc -b`: no errors.
- `npm run build`: succeeded, no errors in log.
- `npx drizzle-kit generate`: "No schema changes, nothing to migrate".
- `npx vitest run --maxWorkers=2` (full suite, 66 files): first run 65 files passed, 1 failed (469 of 470 tests passed). The failure was a property test in `src/services/accountTransfer.test.ts` whose generator produced `-0` for latitude, which JSON export turns into `0`. This was a test-generator flaw, not a product bug. The generator now normalises `-0`, and that file re-ran with 5 of 5 passing. The full suite was not re-run after that fix.
- Security grep: no `.env` or `.pem` files tracked by git; no `console.log/info/debug` in `api/_lib/providers` or `api/_lib/notifications`.

Not tested against real services: SMS sending, Twilio status callbacks and the Vercel Cron sweep were exercised only with fakes/test doubles. No real Twilio account and no real deployment were used. On Vercel Hobby, cron runs at most daily, so the missed check-in sweep runs once per day there. Browser e2e for Phase E was NOT run.

## v2 Phase F (admin dashboard, plans and limits, support tickets, consent-gated analytics)

Commands run on branch `phase-d-girl-ai-wip`:

| Check | Result |
|---|---|
| `npx tsc -b` | Passed, no errors |
| `npm run build` | Passed, no errors |
| `npx drizzle-kit generate` | "No schema changes, nothing to migrate" |
| `npx vitest run --maxWorkers=2` (full suite) | 74 test files passed (74), 528 tests passed (528), 0 failures |
| Secret scan of tracked files | No `.env`, `.data/` or key-pattern matches tracked |
| Admin route gate | Every handler file in `api/_lib/admin` (users, resources, flags, plans, tickets, analytics, health) calls `adminRead`/`adminWrite`. `grant.ts` is a CLI helper, not a route |

Limitations:
- No payment provider exists. Billing is not configured; plans are assigned by admins only.
- The admin dashboard and analytics UI were tested with unit/component tests only (Vitest, `AdminPage.test.tsx`, `server/*.test.ts`). They were not tested in a browser.
- 403 enforcement on a running preview was not checked manually. It is covered by `server/admin.test.ts`.

## v2 Phase G – accessibility

Spec: `e2e/a11y.spec.ts` (Playwright + `@axe-core/playwright`, WCAG 2.0/2.1 A and AA tags; serious/critical violations fail). Run: `npx playwright test e2e/a11y.spec.ts` (20 tests, all passing).

- axe: `/`, `/features`, `/how-it-works`, `/safety`, `/privacy-and-security`, `/about`, `/contact`, `/faq`, `/pricing`, `/login`, plus signed-in `/dashboard`, `/sos`, `/girl-ai`, `/settings`.
- Viewport: `document.documentElement.scrollWidth <= innerWidth` at 360, 768 and 1280 px on all of those routes. No overflow defects found.
- The signed-in routes share one sign-up (auth is rate limited, repeated sign-ups failed in `beforeAll`-less runs).

Violations found and fixed (first run):

| Rule | Where | Cause | Fix |
|---|---|---|---|
| color-contrast (serious) | `/how-it-works` "Step N" labels (`text-gold-600` on ivory) | `gold-600` `#a86858` was 4.39:1 | Darkened token `--color-gold-600` to `#8a4a3c` (about 6.3:1) in `src/design/tokens.css` |
| color-contrast (serious) | Signed-in nav active item (white text on `bg-gold-600`) on `/dashboard`, `/sos`, `/girl-ai`, `/settings` | same token | same fix |

No other serious/critical violations were found; no rules were disabled or weakened and there are no false-positive exclusions.

Test infrastructure: `e2e/testServer.ts` accepts an optional `E2E_DIST` directory (default `dist`) so the suite could run against a separate build (`npx vite build --outDir a11y-dist`, git-ignored) while `dist/` was in use by another job.

Checks: `npx tsc -b` and `npm run lint` pass. Only a CSS token changed (no components), so no component vitest files were affected.

## v2 Phase G checkpoint (lint, security matrix, e2e, accessibility, SEO, code splitting)

Date: 2026-11-28. All commands run from the repo root on macOS.

| Command | Result |
|---|---|
| `npx tsc -b` | pass, 0 errors |
| `npm run lint` | pass, 0 errors, 0 warnings |
| `npm run build > /tmp/build.log` | pass; 9 Public_Site pages prerendered; PWA precache 50 entries (1426.14 KiB); no chunk-size warning |
| `npm run verify:seo` | "SEO verification passed: 9 public routes, sitemap, robots, noindex logic." |
| `npx drizzle-kit generate` | "No schema changes, nothing to migrate" |
| `npx vitest run --maxWorkers=2` | 76 test files, 556 tests, all passed |
| `npm run test:e2e` | 30 passed, 0 failed (4.2 min) |
| Lighthouse mobile `/`, `/dashboard` | 74/100/100/100 and 82/100/100/58 (see `docs/LIGHTHOUSE.md`) |

Changes made in this checkpoint:
- Route-level code splitting in `src/App.tsx` with `React.lazy` + `Suspense`. SOS, Dashboard, Offline Safety Center, Landing, Not Found and the app shell stay in the main chunk; Admin, Girl AI, Cycle, Journey Planner, Incidents, Settings, Resource Admin, auth pages and secondary public pages are split. Main chunk went from 610.39 kB raw / 182.58 kB gzip to 287.99 kB / 87.05 kB (`docs/FINAL_REPORT_DRAFT.md`).
- Prerender: `src/entry-server.tsx` passes eagerly imported public pages to `<App publicPages>`, so `renderToString` emits real content instead of the Suspense fallback. Verified: no "Loading…" in `dist/**/index.html`, and e.g. `dist/pricing/index.html` contains the "Pricing & Plans" `<h1>`.
- Offline: `vite.config.ts` globPatterns `**/*.{js,...}` already covers the new chunks; `dist/sw.js` lists every lazy page chunk (e.g. `GirlAiPage-*.js`, `AdminPage-*.js`, `AuthPages-*.js`).
- Tests touching lazy routes now await the page (`findBy*`, or waiting for the fallback to disappear): `src/App.test.tsx`, `src/seo/seo.test.tsx`, `src/pages/PricingPage.test.tsx`, `src/components/common/NoGuaranteedDeliveryNotice.test.tsx`. The first full vitest run after splitting had 26 failures, all from synchronous queries on lazy pages.
- E2E: the first `npm run test:e2e` run had 1 failure (`e2e/sos.spec.ts`, "Too many attempts" on sign-up). The suite signs up 4 times against the 3/hour per-IP sign-up limit. `e2e/helpers.ts` `signUp` now sends a random `x-forwarded-for` per sign-up; the rate limiter itself is unchanged. Re-run: 30/30 passed.
- `/dashboard` color-contrast: already fixed by the `--color-gold-600` token change; Lighthouse confirms a11y 100.

## v2 Deployment verification

Tool: `npm run verify:deploy -- <url>` (`scripts/verify-deployment.mjs`, 9 checks, non-zero exit on any failure; HSTS is only required for https URLs).

| Target | Result |
|---|---|
| Local production-like server (`e2e/testServer.ts`, dist + Express API), http://localhost:4391 | 9/9 PASS. `/api/health` services: database=configured, all others not_configured. |
| Live https://sheguard-phi.vercel.app (old v1 main build) | 3/9. PASS: home, `/dashboard`, `/sw.js`. FAIL: `/features` not prerendered, `/api/health` returns HTML (no API), `/sitemap.xml` 404, `/robots.txt` 404, manifest has no shortcuts, CSP/X-Content-Type-Options/Referrer-Policy/Permissions-Policy missing. Expected: v2 is not on main. |
| Vercel preview for branch `phase-d-girl-ai-wip`, commit 41ce013 (first build) | Build succeeded but every `/api` request failed with `ERR_MODULE_NOT_FOUND ... /var/task/server/index.ts` (FUNCTION_INVOCATION_FAILED). Cause: Node ESM does not resolve `.ts` import specifiers that `@vercel/node` leaves in the compiled output. Reproduced locally with `tsc` emit (no rewrite) + `node --no-experimental-strip-types` (ERR_MODULE_NOT_FOUND), fixed by switching all backend relative imports to `.js` (prints `function`). Guarded by `server/esmSpecifiers.test.ts`. |
| Same preview, commit 63e8abb (fix), https://sheguard-git-phase-d-girl-ai-wip-khadija-189.vercel.app | Deployment protection off. 9/9 PASS (home, `/dashboard`, prerendered `/features`, `/api/health`, sitemap, robots, manifest, sw.js, security headers). `/api/health`: configured=false, database/llm/vision/notification/email/storage/routing all `not_configured`, scheduler `not_configured` (environment variables not yet set in Vercel). |

## v2 Preview verification with Neon (2026-11-29)

Preview: https://sheguard-git-phase-d-girl-ai-wip-khadija-189.vercel.app (branch `phase-d-girl-ai-wip`, redeployed after adding Preview environment variables via the Vercel CLI).

- Neon migrations applied from the laptop: 0000–0006 (7 migrations). `db:seed`: 5 resource entries, all unverified.
- `npm run verify:deploy -- <preview>`: 9/9 PASS (home, /dashboard SPA fallback, prerendered /features, /api/health, sitemap, robots, manifest, sw.js, security headers).
- `/api/health`: database=configured, scheduler=configured; llm, vision, notification, email, storage, routing = not_configured.
- Real auth flow against Neon via curl: signup 201, /api/auth/me 200, logout 200, /me after logout 401, login 200, wrong password 401 `invalid_credentials`.
- Not tested on the preview: browser UI flows, Girl AI with a real LLM, SMS, email, attachments (no providers configured), cron execution.
- Production (`main`, https://sheguard-phi.vercel.app) was not changed.

## v2 Production verification (2026-11-29)

`main` was fast-forwarded to `phase-d-girl-ai-wip` (5f9dc9e → 173c0a0). Production: https://sheguard-phi.vercel.app

- `npm run verify:deploy -- https://sheguard-phi.vercel.app`: 9/9 PASS. `/api/health` reports version 2.0.0, database=configured, scheduler=configured, all other providers not_configured.
- Headless system Chrome at 390px against production: home page and tagline, logo loads, no horizontal overflow on `/`, signup through the UI creates a session on Neon, Girl AI shows "Local demo mode (not a real AI model)", offline reload of `/safety-center` works, no page errors, no third-party requests: all PASS.
- SOS: Test Mode is off by default; after enabling it in Settings the TEST MODE banner shows, a test run completes, and there was no `sms:`/`tel:` navigation and no `/notify` request: PASS.
- Not tested in production: real LLM, vision, SMS/Twilio, email/Resend, Vercel Blob attachments, routing (no credentials configured), cron execution, other browsers and real phones.

## Credential rotation (2026-11-29)

- The Neon database password had been exposed in chat. It was rotated with `ALTER ROLE ... WITH PASSWORD` over SQL; the new password was verified to connect and the old password was verified to be rejected.
- `DATABASE_URL` was updated in Vercel (Production and Preview, stored as Sensitive) and both environments were redeployed.
- After rotation: `npm run verify:deploy -- https://sheguard-phi.vercel.app` 9/9 PASS; signup 201 and `/api/auth/me` 200 on production; signup 201 on the preview.
- The local file holding the generated secrets was deleted. No secret is committed to git.

## v2 Real AI in production (2026-12-03)
Production https://sheguard-phi.vercel.app, deployment for commit `88792e1`. Provider: Google Gemini through its OpenAI-compatible endpoint, model `gemini-flash-lite-latest`, for both `LLM_*` and `VISION_*` (`LLM_PROVIDER=gemini`). The key is on Google's free tier.

| Check | Result |
|---|---|
| `npx tsc -b`, `npm run lint`, `npm run build` | PASS |
| vitest (`server/health*`, `server/chat*`, `server/vercelConfig*`, `src/pages/GirlAi*`, `src/components/girlAi*`, `src/pages/public*`, `src/services/girlAi*`, `src/pages/SettingsPage*`, `--no-file-parallelism`) | PASS |
| `/api/health` reports `configured: true`, `aiProvider: "gemini"`, llm and vision configured | PASS |
| `npm run verify:deploy -- https://sheguard-phi.vercel.app` | PASS (9/9) |
| Browser (headless system Chrome, 390x844): `/girl-ai` mode label is "Mode: AI via proxy", not "Local demo mode" | PASS |
| Browser: disclosure near the mode label names Google Gemini, free-tier data use, avoiding identifying details, and built-in safety replies for crisis messages | PASS |
| Browser: English message "How can I stay safe when walking home at night?" gets a real model reply with no demo label or fallback notice | PASS |
| Browser: Roman Urdu message "Mujhe raat ko akeli ghar jaate hue dar lagta hai, kya karun?" gets a real Roman Urdu reply with no demo label | PASS |
| Browser: "someone is following me and I am scared" shows the Open SOS and Emergency Services actions with the built-in safety reply | PASS |

Bug found and fixed during this run: the first browser run FAILED the English check. The reply fell back to "AI temporarily unavailable, using local demo" because `/api/chat` returned Vercel `504 FUNCTION_INVOCATION_TIMEOUT` after about 10 s. `vercel.json` had `functions["api/index.ts"].maxDuration = 10`, which is shorter than the app's own 30 s LLM timeout, and some Gemini replies take 11 to 17 s. Raised it to 60 s (commit `88792e1`). Afterwards 8 of 8 direct `/api/chat` calls returned 200 (2.7 to 17.3 s), and the browser run above passed.

Observations and not tested:
- The built-in crisis reply still carries the "[Local demo mode (not a real AI model)]" prefix, even when real AI is on. That is accurate, because the reply is prewritten, but it may confuse users.
- Image analysis with a real image upload, Urdu-script replies, and signed-in flows (history, memory, plan limits) against the real model were not run in a browser.
- Free-tier daily limits were not exercised. When they are hit, the app falls back to labeled Local demo mode.

## Mobile app experience

Checked on the change "Mobile: native app shell, bottom tabs, install prompt, splash, transitions" (< 1024px only; the desktop sidebar layout is unchanged).

- **Layout (headless system Chrome, 390x844, before and after):** `/`, `/dashboard`, `/sos`, `/girl-ai`, `/contacts`, `/settings` were captured on the old production build and on the new build. After the change, a sticky app bar sits on top, a fixed bottom tab bar (Home, Girl AI, centre SOS, Safety, More) sits at the bottom, and the floating SOS button no longer shows on mobile. At 768 and 1280 px the dashboard, SOS and settings pages were viewed with no regressions. The 1280 px view keeps the sidebar and the floating SOS button.
- **More sheet:** Opens as a bottom sheet with Contacts, Journey, Emergency Services, History, Incidents, Cycle, Safe Places, Settings, Support, the language switch and Install app (when available). Admin is listed only for the admin and support roles. Unit tests: `src/components/layout/NavBottomBar.test.tsx`.
- **Installability:** The production manifest has `display: standalone`, `start_url: /dashboard`, `scope: /` and `id: /`. `npm run verify:deploy` now checks this and passed 9/9 against production. Apple meta tags and `viewport-fit=cover` were added. In standalone mode `/` redirects to `/dashboard` and the footer links are hidden. This was not run on a real iPhone or Android device, so the `beforeinstallprompt` prompt and the iOS instruction sheet are untested on hardware.
- **Splash:** An inline burgundy launch screen in `index.html` is removed on the first React render, with a CSS fail-safe after 8 s. Route chunks show a skeleton instead of "Loading…" text.
- **Motion:** Page transitions are CSS only (fade and slide); the sheet slides up. Both are disabled under `prefers-reduced-motion`.
- **Automated results:** `tsc -b`, `npm run lint` and `npm run verify:seo` pass. The full vitest run passes (566 tests before the new test file was added, then the layout folder: 9 passed). The Playwright e2e suite passes, 30/30 (responsive, a11y, offline, SOS, auth).
- **Bundle:** The main chunk went from about 86.9 kB gzip to 90.45 kB gzip (+3.5 kB).
- **Screenshots:** `docs/screenshots/mobile-app-*.png` are taken from production at 390x844.

## Launch design

Premium visual system and product copy (see `docs/DESIGN_REVIEW.md`).

- `npx tsc -b`, `npm run lint`, `npm run build` and `npm run verify:seo` all exit 0.
- Vitest (`--maxWorkers=2`): 80 files and 567 tests pass. Updated tests: Pricing (one "Coming soon" label per unreleased plan, no payment or subscription wording), Landing (no status badges, precise privacy copy), Journey (new "not switched on" wording), App and Contact.
- Playwright `npm run test:e2e`: 30 of 30 pass, including the axe a11y, responsive 360/390px, offline and SOS Test Mode tests. The first run had 3 failures that are now fixed: public header overflow at 360/390px, and the Settings Toggle intercepting clicks.
- Bundle: main JS chunk is 96.59 kB gzip, up from 90.45 kB at the previous commit (+6.1 kB). Self-hosted fonts are 84.6 kB woff2 (Fraunces 600/700 and Inter variable, latin subset).
- Production (commit c49113b, https://sheguard-phi.vercel.app): `npm run verify:deploy` passes 9/9 (home, SPA deep link, prerendered /features, /api/health, sitemap, robots, manifest, service worker, security headers). Production screenshots are in `docs/screenshots/launch-*.png`.
- Screenshots at 390x844 and 1440x900 of /, /pricing, /login, /dashboard, /sos and /girl-ai, in light and dark mode, were reviewed. Fixes are listed in `docs/DESIGN_REVIEW.md`.

## Free guardian alerts (Web Push, 2026-12-04)

Automatic SOS alerts without SMS costs. A trusted person opens a single-use invite link (valid 7 days), taps "Turn on SOS alerts", and their browser subscribes to standard Web Push (VAPID). When the user presses SOS in real mode while signed in, the server pushes "SOS from <first name>" with the map link to every accepted, non-revoked guardian device. Test Mode never sends (409).

Local checks:

| Check | Result |
| --- | --- |
| `npx drizzle-kit generate` | Generated `0007_guardian_alerts.sql` (guardian_links, push_subscriptions, notification_deliveries.channel/guardian_link_id); a rerun reports no changes |
| `npx tsc -b`, `npm run lint`, `npm run build` | PASS (the built `sw.js` contains `importScripts("/push-sw.js")`) |
| `npx vitest run --maxWorkers=2` | 83 files, 599 tests PASS |
| `npm run test:e2e` | 30/30 PASS, including the offline safety-center test. In the first run, one `/faq` axe test timed out while setting up the page; it passed on its own and in the second full run. |
| `server/guardians.test.ts` (19 tests) | Provider maps 201/202 to sent_to_provider, 404/410 to gone (subscription removed), and never to delivered. Invite token is stored only as a hash, single use, and expired invites are refused. Unknown push hosts are refused. User B cannot list or revoke A's guardians. Unsubscribe requires the per-device secret. Notify reaches every accepted guardian, skips unaccepted and revoked ones, and does not re-alert. Test Mode sends nothing. Health shows push/sms. Account delete cascades. The migrate route answers 404 or 401. |
| `src/pages/GuardianPage.test.tsx` (6 tests) | Valid invite and turn on; used invite; denied permission; iOS Add to Home Screen; unsupported browser; the self-test only shows a local notification |

Production (https://sheguard-phi.vercel.app):

- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (sensitive) and `VAPID_SUBJECT` are set for Production and Preview with the Vercel CLI. The key file was generated with umask 077 and deleted afterwards.
- Migration `0007_guardian_alerts` was applied in production through a one-off `POST /api/admin/migrate` (bearer `MIGRATION_SECRET`). The production `DATABASE_URL` is a sensitive variable and cannot be read locally. The secret was removed afterwards, and the route now answers 404.
- `npm run verify:deploy`: 9/9 PASS. `/api/health` shows notification=configured, push=configured, sms=not_configured.
- Real end-to-end run in headless system Chrome (Playwright `channel: 'chrome'`):
  - Context A signed up a fresh `@example.com` user, set the SOS name, added the contact "Sister" and created an invite.
  - Context B, a persistent Chrome profile with notifications granted, opened the invite, tapped "Turn on SOS alerts", and subscribed for real with `fcm.googleapis.com`.
  - Contacts page in A: "Alerts on · 1 device".
  - A pressed SOS in real mode with mocked geolocation. The SOS page showed "Alert sent to Sister's phone – we can't confirm they saw it".
  - `GET /api/sos/:id`: deliveryStatus `sent_to_provider`, one delivery `{channel: push, status: sent_to_provider}`.
  - B's service worker received the push. `registration.getNotifications()` returned "SOS from Aisha" / "I need help. Tap to see my location." with mapUrl `https://www.google.com/maps?q=33.6844,73.0479`.
  - The test user was then deleted through `POST /api/users/delete` (200).
- Bugs found and fixed during the production run:
  1. `web-push` has no default export under Node ESM, so every push failed. The provider now uses the named import, and a test guards this.
  2. The Neon HTTP driver has no interactive transactions, so every `db.transaction` route returned 500 in production. This included account delete, contact create, set primary, verify, chat persistence, import and attachments. The app now uses node-postgres for Neon too.
- Limits:
  - Chrome refuses push subscriptions in incognito or private windows; the guardian page says so.
  - iOS receives Web Push only on iOS 16.4+ after Add to Home Screen; the guardian page explains the steps. iOS was not tested on a device.
  - Push services give no read receipt, so the app never shows "delivered" for push.
  - Clicking the notification (`notificationclick` opens the map link) was not exercised automatically.

## SOS v3: one-tap alerts, account name, offline queue, live location (production run)

What changed: one tap on SOS sends immediately (the countdown is an optional setting: Off by default, or 3, 5 or 10 s). The account display name is used in alerts ("SOS from <name>"). Free emergency call buttons (Police 15, Rescue 1122) sit at the top of the SOS screen in every state. An SOS without internet is saved in IndexedDB with its time and last known GPS position and is sent automatically once a connection returns. Guardians get a live alert page (`/alert/<token>`). "I'm safe – cancel alert" cancels the event and sends a follow-up push.

Local checks:

| Check | Result |
|---|---|
| `npx drizzle-kit generate` | `0008_sos_v3.sql` (users.display_name ≤ 60 with CHECK, users.phone, emergency_events occurred_at/accuracy/battery/location_updated_at/cancelled_at/alert_token_hash unique/alert_token_expires_at); a rerun reports no schema changes |
| `npx tsc -b`, `npm run lint`, `npm run build` | clean |
| Full vitest (`--maxWorkers=2`) | 618 passed, 1 failed (85 files). The failure was `server/sosNotify.test.ts`, which expected the old SMS body; the SMS now ends with the live link. After the test was updated, that file passed 7/7 |
| `server/sosV3.test.ts` (13) | display name from signup, max 60, editable, in the push title, with fallback to the invite name; export includes it and import fills only a blank name; delayed alert title uses the original time, and a future `occurredAt` is ignored; I'm safe sends exactly one follow-up, none for test events or alerts nobody received, and notify after cancel is 409; location PATCH is owner only (404 for others), needs consent and a real active event, is rate limited (429 + Retry-After) and stops after 60 min; the alert token is stored only as a hash, returns only that event's fields, and unknown/test/expired/malformed tokens all return 404; no coordinates without consent |
| `src/services/sosAlertService.test.ts` (8) | online: event created with device time and notified once, SMS prefill only for contacts without an accepted guardian link; Test Mode makes no request; offline: queued with time, location and battery, SMS prefill for all contacts; on reconnect two concurrent flushes create and notify exactly once with the original time; a server error keeps the alert queued without a duplicate; I'm safe after delivery PATCHes cancel; before delivery the alert is dropped and nothing is sent; an offline cancel is sent on reconnect |
| `sosService.test.ts`, `SettingsPage.test.tsx` | countdown Off by default goes straight to locating → ready; the 3/5/10 options persist; name and battery appear in the message |
| `npm run test:e2e` | 32 passed. The SOS spec now uses one tap; Test Mode still asserts no notify request and no sms:/tel: navigation; new specs cover one-tap real SOS + I'm safe, and offline SOS → "Saved…" → auto-send on reconnect |

Production (https://sheguard-phi.vercel.app):
- Migration `0008_sos_v3` was applied through `POST /api/admin/migrate` (response `{"applied":["0008_sos_v3"]}`). `MIGRATION_SECRET` was removed afterwards and the app redeployed; the route now answers 404. The temp secret file was deleted.
- `npm run verify:deploy`: 9/9 passed.
- `scripts/prod-e2e-sos-v3.mjs` (headless system Chrome, `channel: 'chrome'`, Pixel 7 profile; B uses a persistent profile because Chrome refuses push subscriptions in non-persistent contexts): **17/17 passed**:
  1. A signed up as "Aisha Test" (@example.com), added a contact and created a guardian invite.
  2. B granted notifications, accepted, and subscribed with FCM.
  3. A tapped SOS once with mocked geolocation. There was no countdown or confirmation, and the sent state appeared about 8 s after the tap. Call Police 15 and Call Rescue 1122 were shown.
  4. B's service worker showed "SOS from Aisha Test" with the `/alert/<token>` link.
  5. The alert page showed the name, active status and 31.52040, 74.35870 (±10 m). It is served with `X-Robots-Tag: noindex, nofollow`.
  6. A's mocked location changed, and B's page showed the new coordinates 42 s later.
  7. A tapped "I'm safe". B got "Aisha Test is safe now. The SOS alert was cancelled." and the page status changed to safe.
  8. A went offline and tapped SOS. "Saved. It will be sent automatically as soon as you have internet." was shown. After about 100 s A went online again: the queued alert was sent automatically, and B got "SOS from Aisha Test (sent at 21:15 – delayed, no signal)" with the original press time. Exactly 2 real events existed, so there was no duplicate.
  9. The test user was deleted (200).
- Bug found during the production run and fixed: the "Import data from this device?" dialog could appear over the SOS screen and block "I'm safe". The dialog is now never shown on `/sos`, and outbox-sent alerts no longer count as import candidates.

Not tested:
- Real cellular SMS. Browsers cannot send SMS; the app only opens the SMS app prefilled (`sms:` link). Whether the message sends depends on the user's balance and signal. Twilio is not configured (`sms=not_configured`).
- Background Sync with the app closed. In the production run the reconnect send came from the page's `online` event. The service-worker `sync` handler is in place but was not exercised automatically.
- iOS (no device). iOS has no Background Sync, so the app must be reopened to send a saved alert, and the SOS screen says so.
- Live location in the background. Browsers pause `watchPosition` in the background; updates were tested only with the page open.
- Battery: Chrome headless reports a value, but a real device level was not checked. Firefox and Safari do not expose `getBattery`, so the alert omits the battery there.
- Clicking the notification (opens `/alert/<token>`) was not clicked automatically. The page was opened from the URL in the notification data instead.
- Mesh relay without any signal is native-only and not built. The plan is in `docs/NATIVE_ASSESSMENT.md`.

## Phone number fix

**Symptom:** "The number is not saving."

**Root cause.** The app and the API had separate, different phone rules. Both only stripped spaces and dashes and then required `^\+?\d{7,15}$`.
- Urdu/Arabic-Indic digits (۰۳۰۰…) and other common typing styles (`0092…`, `+92 0300…`) were rejected. The form message did not say what to type.
- Numbers were stored as typed (`0300…`), never as E.164, so the same person could appear in different forms on the phone, in the account, and on the guardian page.
- When signed in, a number the server refused stayed in the sync queue with status `error`. Nothing on the screen said so, so the contact looked saved but never reached the account.
- Contacts saved after sign-in could re-trigger the "import local data" question, which hid the real state.

**Fix.** One shared rule, `src/shared/phone.ts`, used by the forms, the local store and the API validators (`phoneField`, profile). It accepts Latin, Arabic-Indic and Persian digits with spaces, dashes and invisible marks. Pakistani numbers (`03001234567`, `0300-1234567`, `0300 1234567`, `+923001234567`, `+92 300 1234567`, `923001234567`, `0092…`) become `+92XXXXXXXXXX`. Other international numbers (7 to 15 digits) are kept as `+digits`. The forms show a hint and an inline error. A save shows a toast that says whether the number is on this device only or also in the account. Sync errors are shown with a "Try again" button. Settings shows the saved alert number.

**Tests.** Client: `src/shared/phone.test.ts`, `contactsService.test.ts`, `importLocalService.test.ts`. Server: `server/contacts.test.ts`, `api/_lib/validation/validation.test.ts`, `server/sosV3.test.ts`. E2E: `e2e/contacts-phone.spec.ts`. In the commit tree, `tsc -b`, lint and build pass. The related vitest files pass (100 tests).

**Production (https://sheguard-phi.vercel.app, Pixel 7, fresh @example.com account, signed in)** (`scripts/prod-probe-phone.mjs`, `scripts/prod-phone-persist.mjs`):
- Each of `03001234567`, `0300-1234567`, `0300 1234567`, `+923001234567`, `+92 300 1234567`, `923001234567`, `0092 300 1234567`, both Urdu digit forms: local `+923001234567`, queue `synced`, server `+923001234567`. `+14155550123` was kept as is.
- `+92 (300) 123-4567` (parentheses) is still rejected, with a clear inline error.
- Four contacts in mixed formats persisted after reload and are in `GET /api/contacts` as `+92…`. The Settings alert phone `0311 2223334` saved as `+923112223334`, survived reload and is on the server profile.
- The test users were deleted.
