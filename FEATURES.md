# SHEGUARD Features

Status meanings: **Implemented** = built and working in the app. **Prototype** = built but simulated, partial, or with clear limits. **Planned** = not built.
"Tested" means covered by [TESTING_REPORT.md](TESTING_REPORT.md) (real Chrome run) or the vitest files listed there. Unit-test coverage in code is noted only where a test file exists.

| Feature | Status | Needs internet | Needs API key | Needs cellular | Notes |
|---|---|---|---|---|---|
| Trusted Contacts (add/edit/delete/primary/share) | Implemented | No | No | No | IndexedDB. Add flow browser-tested offline. Unit tests: `contactsService.test.ts`. |
| SOS flow (hold/double-tap, countdown, cancel) | Implemented | No | No | No | Countdown 3-30s, default 5s. Double-tap, cancel, countdown browser-tested. Hold-1s path not tested. |
| SOS Test Mode | Implemented | No | No | No | Opens no SMS/share/call. Browser-tested. |
| SOS location | Implemented | No (GPS) | No | No | Denied path tested. Granted path not tested in a browser. |
| SMS preparation (`sms:` link) | Prototype | No | No | **Yes** | Opens the SMS app; user presses send. Link format checked in Chrome only; real phone not tested. |
| Web Share fallback | Prototype | Depends on browser | No | No | Feature-detected. Not tested. |
| Floating SOS button | Implemented | No | No | No | In-app only. No over-app overlay. |
| Emergency Services directory | Prototype | No | No | No | Seed numbers 15, 1122, 115, 16, 1043. **All unverified.** |
| Resource Admin (edit/import/export JSON) | Implemented | No | No | No | Edit resets status to unverified. Unit tests exist. |
| Offline Safety Center | Implemented | No | No | No | Offline load browser-tested on `/contacts` and `/safety-center`. |
| PWA install / service worker | Implemented | First visit only | No | No | SW activation and offline reload tested. "Add to Home Screen" not tested. |
| Online/Offline indicator | Implemented | No | No | No | Tested in browser. |
| Girl AI, Local Demo Mode | Prototype | No | No | No | Prewritten topic replies, **not a real AI**, labelled in the UI. English and Roman Urdu replies tested. |
| Girl AI via Backend_Proxy (real LLM) | Prototype | **Yes** | **Yes** (server-side) | No | Not tested. Client uses relative `/api/*` paths, so proxy must be same-origin. |
| Danger / self-harm keyword triggers | Prototype | No | No | No | Simple keyword checks; shows SOS/Emergency options first. Can miss or over-trigger. |
| Journey Planner | Prototype | No | No | No | Checklist, check-in reminders while the app is open. No buddy notifications. |
| Safe Places | Implemented | No | No | No | Map links open a maps site/app (needs internet to load a map). |
| Incident Documentation | Implemented | No | No | No | Draft/final, export/print. Stored unencrypted on device. |
| Safety History | Implemented | No | No | No | Local records with sync-state labels. |
| Fake Call | Prototype | No | No | No | On-screen simulation only; no real call. Located on the Safety Center page. |
| Duress PIN | Prototype | No | No | No | Setup (salted PBKDF2 hashes) and a test flow only. Does not lock the app and sends nothing. |
| Sync queue + sample `/api/sync` | Prototype | Yes | No | No | Sends queue metadata only, and only if `VITE_SYNC_ENDPOINT` is set. Sample server stores nothing. Browser sync not tested. |
| Language switch (EN / Urdu / Roman Urdu) | Prototype | No | No | No | Partial, not native-reviewed, English fallback. End-to-end switch not browser-tested. |
| Pricing page (Free / Premium / Organization) | Prototype | No | No | No | Information only; Premium/Org features are "Coming soon" labels. No payments. |
| Native Android/iOS apps | Planned | - | - | - | Not built. |
| Android overlay SOS | Planned | - | - | - | Not possible in a browser. |
| Background location / tracking | Planned | - | - | - | Not built. |
| Multi-user Journey Buddy network | Planned | - | - | - | Needs a backend. |
| Satellite SOS | Planned | - | - | - | Not built. |
| University admin dashboard | Planned | - | - | - | Not built. |
| Real payments / subscriptions | Planned | - | - | - | Not built. |

## Optional accounts (v2 Phase B)
- Sign up, log in, log out, forgot/reset password and email verification (needs a server with a database; the app still works fully without an account).
- Account menu while signed in; Settings > Account & privacy has consent toggles, **Download my data** (JSON export) and **Delete my account** (password required).
- Password reset and verification emails are only sent when an email provider is configured. Otherwise the app says it cannot confirm that a message was sent.
- When signed in with a configured backend, trusted contacts, SOS records (including Test_Mode runs, stored with mode `test` and no deliveries), journeys, incident reports and consent changes are stored per account through the offline Sync_Queue. A record shows "synced (backend acknowledged)" only after a 2xx answer; that never means a message reached a person. On first sign-in the app asks before importing data already on the device. Importing an export file never restores consent as granted.
- Not yet on the server: conversations, AI memory, cycle data (Phase D).

## Missed check-in sweep (v2 Phase E)
`GET /api/cron/check-ins` (protected by `CRON_SECRET`) marks overdue check-ins on active journeys as missed, exactly once, and hands an SMS to verified, consenting contacts of journeys shared with consent. Without an SMS provider it only records the missed check-in. On the Vercel Hobby plan the scheduled job runs once per day ([Vercel docs](https://vercel.com/docs/cron-jobs/usage-and-pricing)), so alerts are not real-time unless you use Pro or an external scheduler.
