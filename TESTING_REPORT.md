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
