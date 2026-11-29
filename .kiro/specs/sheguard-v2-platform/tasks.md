# Implementation Plan: SHEGUARD v2 Platform

## Overview

Convert the design into incremental coding tasks across Phases A–G. Each phase ends with a checkpoint (`npm run build`, `npm test`, `npm run preview` smoke check) and a commit task, so the app stays deployable to Vercel throughout (Requirement 1.3, 1.5). Property-based tests (fast-check, ≥100 runs) implement the 18 Correctness Properties from `design.md`; they are placed as optional (`*`) sub-tasks immediately after the implementation they validate.

## Tasks

- [x] 1. Phase A setup: brand asset pipeline and design tokens
  - Add `sharp` as a devDependency; write `scripts/generate-brand-assets.mjs` reading `public/brand/sheguard-logo.png` and generating the icon/header/OG derivatives table from `design.md` (never modifying the source file); keep `scripts/generate-icons.mjs` as `scripts/generate-icons-fallback.mjs` for the no-logo case
  - Add `"prebuild": "node scripts/generate-brand-assets.mjs"` to `package.json`
  - Create `src/design/tokens.css` with the sampled burgundy/rose-gold/ivory custom properties; update `tailwind.config.ts` to map `brand`/`gold`/`ivory` colors to those variables, removing `plum`/`lavender`/`accent`
  - Update `index.html` `theme-color` and `public/manifest.webmanifest` `theme_color`/`background_color` to the new palette
  - _Requirements: 2.1, 2.3, 2.5, 2.7, 2.8, 3.1_

- [x] 2. Phase A: UI_Kit components
  - [x] 2.1 Create `src/components/ui/` primitives (`Button`, `Card`, `FormField`, `Modal`, `Alert`, `Badge`) with visible labels, focus-visible rings and documented contrast ratios; re-export existing `LoadingState`/`EmptyState`/`ErrorState` under a unified props contract
    - _Requirements: 3.2, 3.4_
  - [ ]* 2.2 Write unit tests asserting each UI_Kit component renders a label/role and a focus style class
    - _Requirements: 3.4_
  - [x] 2.3 Implement `NavSidebar` and refactor `AppShell.tsx`/`NavBottomBar` behind a `useMediaQuery('(min-width: 1024px)')` breakpoint
    - _Requirements: 4.2, 4.3_
  - [ ]* 2.4 Write unit tests for the breakpoint switch (sidebar at ≥1024px, bottom nav below)
    - _Requirements: 4.2, 4.3_

- [x] 3. Phase A: redesign pages with UI_Kit and Brand_Palette
  - Update Landing, Dashboard, SOS, Girl AI, Journey Planner, Emergency Services, Trusted Contacts, Offline Safety Center, Safe Places, Incident Documentation, Safety History, Settings, Pricing, About and Resource Admin pages to consume `src/components/ui/*` and the new palette instead of page-specific markup
  - Keep `FloatingSosButton`, `OnlineIndicator` and `Footer` present on in-app pages
  - _Requirements: 4.1, 4.4, 4.5, 4.6_

- [x] 4. Phase A: Public_Site pages and SEO layer
  - [x] 4.1 Build/extend Public_Site pages (home hero+sections, features, how-it-works, safety, privacy-and-security, about, contact, FAQ, pricing) with honesty-status badges where features depend on configuration
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  - [x] 4.2 Add `react-helmet-async` (or equivalent) per-route `title`/meta-description/canonical/OG/Twitter-card/JSON-LD, and `public/robots.txt` + a generated `/sitemap.xml` build step listing Public_Site URLs; set `noindex` on authenticated/admin/auth routes
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.6, 24.7_
  - [x] 4.3 Write `scripts/prerender.mjs` that renders each Public_Site route to static HTML into `dist/` as a `postbuild` step, and document the prerendering-vs-SPA decision and justification already captured in `design.md`
    - _Requirements: 24.8, 24.9_
  - [ ]* 4.4 Write unit tests for the sitemap-generation function (given a route list, output contains each URL once) and the `noindex` route-list function
    - _Requirements: 24.3, 24.4_

- [x] 5. Phase A checkpoint
  - Run `npm run build` and `npm test`; verify responsive layout at 360px/768px/1280px and that prerendered Public_Site HTML contains the page `h1` without executing JavaScript; ensure all tests pass, ask the user if questions arise
  - Commit as one logical change: "Phase A: brand, design system, redesign, SEO"

- [x] 6. Phase B setup: database schema and migrations
  - [x] 6.1 Add `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless`, `@node-rs/argon2`, `zod` as dependencies; create `db/schema.ts` with all tables from `design.md`'s Data Models section, including constraints and indexes
    - _Requirements: 8.2, 8.4_
  - [x] 6.2 Generate and commit `db/migrations/0001_init.sql` via `drizzle-kit generate`; write `db/migrate.ts` to apply pending migrations in order inside a transaction
    - _Requirements: 8.3_
  - [ ]* 6.3 Write database tests that apply the Migration_Set to an empty test database and assert every foreign key, uniqueness constraint (including the single-primary-contact partial index) and documented index exists
    - _Requirements: 8.4, 27.5_
  - [x] 6.4 Add `docker-compose.yml` (postgres:16-alpine) and `docs/LOCAL_DEV.md` documenting the one command sequence to run the app and API locally against it
    - _Requirements: 8.5, 8.6_

- [x] 7. Phase B: API core library
  - [x] 7.1 Implement `api/_lib/db.ts` (Drizzle client singleton over the Neon serverless driver, `not_configured` state when `DATABASE_URL` is unset), `api/_lib/crypto.ts` (Argon2id hash/verify, AES-256-GCM encrypt/decrypt, SHA-256 token hashing)
    - _Requirements: 8.1, 8.7_
  - [ ]* 7.2 Write property test for Property 1 (password hashes never store plaintext) and Property 4 (reset/verification tokens never stored in plaintext)
    - **Property 1: Password hashes never store plaintext**
    - **Property 4: Reset and verification tokens are never stored in plaintext**
    - **Validates: Requirements 6.1, 6.9**
  - [x] 7.3 Implement `api/_lib/session.ts` (httpOnly/Secure/SameSite=Lax cookie issuance and verification middleware) and `api/_lib/audit.ts` (`writeAuditLog`)
    - _Requirements: 6.2, 6.4, 7.1, 7.10, 7.11_
  - [x] 7.4 Implement `api/_lib/rateLimit.ts` (Postgres-backed token bucket per client+route) and a CSRF check (Origin header + token) applied as middleware on state-changing routes
    - _Requirements: 7.6, 7.8_
  - [ ]* 7.5 Write property test for Property 7 (rate limiting trips at the configured threshold)
    - **Property 7: Rate limiting trips at the configured threshold**
    - **Validates: Requirements 7.6**
  - [x] 7.6 Implement `api/_lib/validation/*.ts` zod schemas for auth, contacts, journeys, incidents, resources, consent request shapes
    - _Requirements: 7.5_
  - [ ]* 7.7 Write property test for Property 6 (invalid request bodies rejected before handler logic runs) using generated malformed payloads per schema
    - **Property 6: Invalid request bodies are rejected before handler logic runs**
    - **Validates: Requirements 7.5**

- [x] 8. Phase B: authentication routes
  - [x] 8.1 Implement `api/auth/signup.ts`, `login.ts`, `logout.ts` using `api/_lib/session.ts` and `api/_lib/crypto.ts`; wire security headers (CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, HSTS) in the shared Express app
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 7.3, 7.9_
  - [ ]* 8.2 Write property test for Property 2 (login failure is indistinguishable)
    - **Property 2: Login failure is indistinguishable**
    - **Validates: Requirements 6.3**
  - [x] 8.3 Implement `api/_lib/providers/email.ts` (`EmailProvider` interface, `ResendEmailProvider`, `NullEmailProvider`) and `api/auth/request-reset.ts`, `reset.ts`, `verify-email.ts`
    - _Requirements: 6.5, 6.6, 6.7, 6.8_
  - [ ]* 8.4 Write property test for Property 3 (password reset invalidates all sessions)
    - **Property 3: Password reset invalidates all sessions**
    - **Validates: Requirements 6.6**
  - [x] 8.5 Implement `api/users/export.ts` and `api/users/delete.ts` (data export file, account deletion retaining only a content-free Audit_Log entry) and the consent management/privacy settings pages in the client
    - _Requirements: 6.10, 6.11, 6.12_
  - [x] 8.6 Extend `/api/health` to report configuration state (Database, LLM, Vision, Notification, email, Private_Storage, Routing) without exposing secrets
    - _Requirements: 8.12_
  - [ ]* 8.7 Write API integration tests (supertest) for signup/login/logout/reset flows and authorization 401/403 responses against the local test database
    - _Requirements: 7.3, 7.4, 27.4_

- [x] 9. Phase B checkpoint
  - Run `npm run build`, `npm test`, TypeScript type checking for `api/`; verify security headers and CSRF protection on a running preview; ensure all tests pass, ask the user if questions arise
  - Commit as one logical change: "Phase B: backend, database and authentication"

- [x] 10. Phase C: contacts, consent and ownership authorization
  - [x] 10.1 Implement `api/contacts/index.ts`, `[id].ts`, `verify.ts` (CRUD, phone validation, primary-contact invariant, verification state) and `api/consent/index.ts`
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8, 6.12_
  - [ ]* 10.2 Write property test for Property 15 (contact phone number validation) and Property 16 (exactly one primary contact is preserved)
    - **Property 15: Contact phone number validation**
    - **Property 16: Exactly one primary contact is preserved**
    - **Validates: Requirements 19.2, 19.7**
  - [ ]* 10.3 Write property test for Property 5 (cross-user ownership isolation) against the contacts route
    - **Property 5: Cross-user ownership isolation**
    - **Validates: Requirements 7.2**

- [x] 11. Phase C: SOS, journeys and incidents persistence
  - [x] 11.1 Implement `api/sos/index.ts`/`[id].ts` (Emergency_Event storage with mode/location-consent/Delivery_Status fields), `api/journeys/index.ts`/`[id].ts`/`checkins.ts`, and `api/incidents/index.ts`/`[id].ts`
    - _Requirements: 9.1, 16.1, 16.7, 16.8, 16.10, 18.1, 18.3, 18.4, 21.1, 21.7_
  - [x] 11.2 Implement `api/_lib/providers/storage.ts` (`BlobStorage` interface, `VercelBlobStorage`, `NullStorage`) and `api/incidents/attachments.ts` with signed-URL generation (5-minute expiry) and metadata-stripping/warning for uploaded images
    - _Requirements: 21.2, 21.3, 21.4, 21.5, 21.8, 21.9
  - [ ]* 11.3 Write property test for Property 18 (signed attachment URLs expire) using a mocked clock
    - **Property 18: Signed attachment URLs expire**
    - **Validates: Requirements 21.3**
  - [x] 11.4 Implement `api/resources/index.ts`/`[id].ts`/`verify.ts` (Resource_Entry CRUD restricted to Admin_Users, verification writes an Audit_Log entry)
    - _Requirements: 20.1, 20.2, 20.4, 20.5, 20.6, 20.7, 20.8_
  - [ ]* 11.5 Write property test for Property 17 (unverified labeling is a pure function of source and verification date)
    - **Property 17: Unverified labeling is a pure function of source and verification date**
    - **Validates: Requirements 20.3**

- [x] 12. Phase C: client offline queue and import flow
  - [x] 12.1 Extend `src/services/syncService.ts` and the `syncQueue` IndexedDB store so queued contact/SOS/journey/incident/consent records are sent to the new API routes when connectivity returns, marked "pending" until confirmed, and kept with an error state and retry/delete on rejection
    - _Requirements: 9.2, 9.3, 9.4_
  - [x] 12.2 Implement the first-sign-in IndexedDB-to-account import flow (explicit user confirmation before import) and the "Local-only mode – data stays on this device" persistent label
    - _Requirements: 8.8, 8.9, 8.10_
  - [x] 12.3 Implement export/import file generation reusing `api/users/export.ts` and a client import screen for re-importing into an empty account
    - _Requirements: 9.7_
  - [ ]* 12.4 Write property test for Property 8 (export then import round-trips a User's data)
    - **Property 8: Export then import round-trips a User's data**
    - **Validates: Requirements 9.7, 6.10**
  - [ ]* 12.5 Write integration tests confirming SOS preparation, Test_Mode, Offline_Safety_Mode and the Emergency Services directory remain usable without a Session
    - _Requirements: 9.5_

- [x] 13. Phase C checkpoint
  - Run `npm run build`, `npm test`; verify offline-to-online sync against the local test database on a running preview; ensure all tests pass, ask the user if questions arise
  - Commit as one logical change: "Phase C: server-side contacts, SOS, journeys, incidents, resources, consent"

- [x] 14. Phase D: conversations, memory and cycle persistence
  - [x] 14.1 Implement `api/conversations/index.ts`/`[id].ts`/`messages.ts` (per-user conversation storage, rename/delete) and extend `api/chat.ts` to persist messages in Account_Mode while keeping the existing `/api/chat` contract
    - _Requirements: 8.11, 10.1, 10.10_
  - [x] 14.2 Build the Safety_Rules system-prompt constructor shared by `api/chat.ts` and `api/_lib/providers/llm.ts`
    - _Requirements: 10.2, 10.3, 10.4, 10.5, 10.9, 10.12_
  - [ ]* 14.3 Write property test for Property 9 (safety rules prompt is always prepended)
    - **Property 9: Safety rules prompt is always prepended**
    - **Validates: Requirements 10.2**
  - [x] 14.4 Extend `api/_lib/providers/llm.ts` with per-User Girl_AI rate limiting, timeout handling and Local_Demo_Mode labeling (not-configured / error fallback)
    - _Requirements: 10.6, 10.7, 10.8, 10.11_
  - [x] 14.5 Implement `api/memory/index.ts`/`[id].ts` gated on a granted AI-memory Consent_Record, with propose-then-approve flow and delete-all
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_
  - [x] 14.6 Implement `api/cycle/index.ts`/`[id].ts` with date validation, symptom-based professional-consultation suggestion, delete-all and export inclusion, gated client sharing-with-Girl_AI toggle
    - _Requirements: 14.1, 14.2, 14.3, 14.6, 14.7, 14.8, 14.9, 14.10_
  - [ ]* 14.7 Write property test for Property 10 (cycle record date validation) and Property 11 (cycle estimate is a deterministic function of history, always labeled)
    - **Property 10: Cycle record date validation**
    - **Property 11: Cycle estimate is a deterministic function of history, always labeled**
    - **Validates: Requirements 14.1, 14.2, 14.4, 14.5**

- [x] 15. Phase D: vision, voice and avatar
  - [x] 15.1 Implement `api/_lib/providers/vision.ts` and image-upload consent/validation flow (content-signature + size checks server-side, client type/size rejection messages, no retention unless the user saves it)
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7_
  - [x] 15.2 Implement voice input/output (`useSpeechRecognition`, `useSpeechSynthesis` hooks) with unsupported-browser and denied-microphone fallbacks, and the voice-call-style screen (mute/end/speaker/state)
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8_
  - [x] 15.3 Implement `Avatar.tsx`, `useSpeechAmplitude.ts` (boundary-event viseme approximation with fixed-rate fallback) and `useMicAmplitude.ts` (AnalyserNode-driven listening animation), honoring `prefers-reduced-motion` and pausing while hidden
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_
  - [ ]* 15.4 Write unit tests for the avatar state machine (idle/listening/thinking/speaking transitions) and the reduced-motion static-pose fallback
    - _Requirements: 12.5_

- [x] 16. Phase D checkpoint
  - Run `npm run build`, `npm test`; manually-scripted smoke check of voice/avatar unsupported-browser fallbacks is out of scope for automation and is deferred to Phase G's Playwright suite; ensure all tests pass, ask the user if questions arise
  - Commit as one logical change: "Phase D: Girl AI v2 voice, avatar, memory, cycle tracker, vision"

- [x] 17. Phase E: notification provider and SOS delivery status
  - [x] 17.1 Implement `api/_lib/providers/notification.ts` (`NotificationProvider` interface, `TwilioProvider`, `NullNotificationProvider`) and wire `api/sos/index.ts` to offer provider sends only when configured and the contact is verified/consented
    - _Requirements: 16.2, 16.5, 16.6, 16.9_
  - [x] 17.2 Implement `api/notifications/webhooks/twilio.ts` verifying `X-Twilio-Signature` before any Delivery_Status update, storing one `notification_deliveries` row per contact
    - _Requirements: 16.3, 16.4, 16.11_
  - [ ]* 17.3 Write property test for Property 12 (delivery status reflects only the latest valid provider callback) and Property 13 (webhook signature verification is sound and complete) using a mock Twilio signer
    - **Property 12: Delivery status reflects only the latest valid provider callback**
    - **Property 13: Webhook signature verification is sound and complete**
    - **Validates: Requirements 16.3, 16.4, 16.11**

- [x] 18. Phase E: journeys check-in scheduler
  - [x] 18.1 Implement `api/cron/check-ins.ts` (Check_In_Job sweep marking overdue check-ins "missed" and triggering the notification workflow) and add the `crons` entry to `vercel.json`
    - _Requirements: 18.2, 18.5, 18.6, 18.8_
  - [ ]* 18.2 Write property test for Property 14 (missed check-in detection is idempotent)
    - **Property 14: Missed check-in detection is idempotent**
    - **Validates: Requirements 18.5**
  - [x] 18.3 Implement `api/_lib/providers/routing.ts` (`RoutingProvider` interface, `OsrmProvider`, `NullProvider`) and wire the Journey Planner page to show route/distance when configured, "Not configured" label otherwise
    - _Requirements: 18.9, 18.10, 18.11_
  - [x] 18.4 Display the last Check_In_Job run time on the Journey Planner page and the "awaiting configuration" labeling when no provider/scheduler is set
    - _Requirements: 18.7, 18.8_

- [x] 19. Phase E checkpoint
  - Run `npm run build`, `npm test`; verify the Twilio webhook route rejects an invalid signature on a running preview; ensure all tests pass, ask the user if questions arise
  - Commit as one logical change: "Phase E: notifications, SMS and missed check-in"

- [x] 20. Phase F: admin dashboard
  - [x] 20.1 Implement `api/admin/users.ts` (list/suspend/reactivate/change role), `api/admin/resources.ts`, `api/admin/flags.ts`, `api/admin/plans.ts`, `api/admin/analytics.ts`, `api/admin/health.ts`, all enforcing the `admin` Role server-side
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.8_
  - [x] 20.2 Seed `plans` (Free/Premium/Organization) in a migration and enforce Girl_AI daily message limits server-side via `usage_counters`; label Premium/Organization billing "Planned – not implemented" in the client with no checkout UI
    - _Requirements: 23.5, 23.6, 23.7_
  - [x] 20.3 Implement `api/support-tickets/index.ts` and the signed-in Support_Ticket form/status view, and wire `api/contact.ts` form submission (Public_Site) to create a Support_Ticket, with the "awaiting configuration" contact-email fallback when the API is not configured
    - _Requirements: 5.6, 5.7, 23.9_
  - [x] 20.4 Build the client Admin_Dashboard pages (user management, resources, flags, plans, usage/analytics, tickets, system health) consuming the admin routes and `/api/health`
    - _Requirements: 23.4, 23.8_
  - [x] 20.5 Implement analytics-consent-gated event collection (no third-party trackers) and aggregate-only analytics display
    - _Requirements: 23.10, 23.4_
  - [ ]* 20.6 Write API integration tests asserting a non-admin User receives 403 on every admin route and that role/suspend/flag changes write an Audit_Log entry
    - _Requirements: 7.4, 23.3_

- [x] 21. Phase F checkpoint
  - Run `npm run build`, `npm test`; verify admin-route 403 enforcement on a running preview; ensure all tests pass, ask the user if questions arise
  - Commit as one logical change: "Phase F: admin, plans and analytics"

- [x] 22. Phase G: security and dependency hardening
  - [x] 22.1 Add `npm run lint` (ESLint configuration) and run it; fix reported issues; run full TypeScript type checking for `src/`, `server/` and `api/`
    - _Requirements: 27.1, 27.2_
  - [x] 22.2 Write/extend API integration tests covering authentication, authorization isolation across every resource type, rate limiting and Audit_Log writes for every sensitive action listed in Requirement 7.10
    - _Requirements: 7.10, 27.4_
  - [x] 22.3 Verify security headers (CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, HSTS) are present on the Production_Domain configuration and `.env.example` files document every environment variable with its honesty status when unset
    - _Requirements: 7.9, 26.2, 26.3_

- [x] 23. Phase G: end-to-end, accessibility and performance verification
  - [x] 23.1 Add Playwright (or, if its browser install is blocked, `puppeteer-core` pointed at the installed system Chrome) and write e2e specs for sign-up, login, SOS Test_Mode (asserting no network/provider calls), Girl_AI local-demo fallback, and logout
    - _Requirements: 27.6_
  - [x] 23.2 Add `@axe-core/playwright` accessibility checks for each Public_Site page and a representative authenticated page, and viewport checks at 360px/768px/1280px for no horizontal scroll
    - _Requirements: 25.7, 27.7_
  - [x] 23.3 Write a script verifying SEO metadata (unique title/description/canonical/OG/JSON-LD) and `/sitemap.xml`/`/robots.txt` content against the built output
    - _Requirements: 24.1, 24.2, 24.3, 24.5, 24.6, 27.7_
  - [x] 23.4 Run the `lighthouse` CLI against a local preview for home and dashboard at mobile/desktop if headless Chrome is available in the execution environment, writing scores to `docs/LIGHTHOUSE.md`; otherwise record in `docs/LIGHTHOUSE.md` that it was not run and why
    - _Requirements: 25.4, 25.5_
  - [x] 23.5 Record the production bundle size per chunk from the Phase G build output into the Final_Report draft
    - _Requirements: 25.6_

- [x] 24. Phase G checkpoint
  - Run `npm run build`, `npm test`, `npm run lint`, and the Phase G e2e/accessibility/SEO scripts; ensure all tests pass, ask the user if questions arise
  - Commit as one logical change: "Phase G: hardening and verification"

- [x] 25. Phase G: deployment verification and documentation
  - [x] 25.1 Update `vercel.json` so the SPA rewrite explicitly excludes `^/api/` and add the Vercel Cron entry for `api/cron/check-ins.ts`; document required Vercel dashboard environment variables in `docs/DEPLOYMENT.md`
    - _Requirements: 26.4, 26.9_
  - [x] 25.2 Write a script that, given a base URL, issues HTTP requests to the home page, `/api/health`, `/sitemap.xml`, `/robots.txt` and `/manifest.webmanifest`, and fails loudly (non-zero exit, printed reason) if any check fails, for use before reporting deployment success
    - _Requirements: 26.7, 26.10_
  - [x] 25.3 Write `docs/NATIVE_ASSESSMENT.md` from the design's Native Android/iOS Feasibility table, marking every capability "Not implemented or requires platform support – requires native development"
    - _Requirements: 17.7, 17.8_
  - [x] 25.4 Write/maintain `docs/STATUS.md` assigning one of the three honesty statuses to every v2 capability listed in the requirements document
    - _Requirements: 1.7_

- [x] 26. Phase G: final completion report
  - [x] 26.1 Assemble the Final_Report containing the fourteen required items (architecture, pages redesigned, CSS/UI improvements, features implemented, features needing credentials, database changes, security improvements, SEO improvements, tests and results, build status, Vercel status, limitations, environment variables, native-only features), stating as passed only checks actually run with their outputs, and assigning one of the three honesty statuses to every listed feature
    - _Requirements: 25.8, 25.9, 25.10, 27.9, 27.10_

## Notes

- Tasks marked with `*` are optional property/unit/integration test sub-tasks and can be skipped for a faster MVP pass; core implementation tasks are never marked optional.
- Every property test sub-task references its design document property number and the requirements it validates, per the Correctness Properties section of `design.md`.
- Checkpoints after each phase keep the app in a build-passing, test-passing, Vercel-deployable state at all times (Requirement 1.3, 1.5).
- Phase G's deployment-verification and Final_Report tasks only report success for checks that were actually executed; a check that could not run (e.g. Lighthouse without headless Chrome, Playwright without a browser download) is recorded as not run with its reason, never assumed to pass.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.3"] },
    { "id": 2, "tasks": ["2.2", "2.4", "3", "4.1"] },
    { "id": 3, "tasks": ["4.2"] },
    { "id": 4, "tasks": ["4.3"] },
    { "id": 5, "tasks": ["4.4"] },
    { "id": 6, "tasks": ["5"] },
    { "id": 7, "tasks": ["6.1", "6.4"] },
    { "id": 8, "tasks": ["6.2"] },
    { "id": 9, "tasks": ["6.3"] },
    { "id": 10, "tasks": ["7.1", "7.3", "7.4", "7.6"] },
    { "id": 11, "tasks": ["7.2", "7.5", "7.7"] },
    { "id": 12, "tasks": ["8.1"] },
    { "id": 13, "tasks": ["8.2", "8.3"] },
    { "id": 14, "tasks": ["8.4", "8.5", "8.6"] },
    { "id": 15, "tasks": ["8.7"] },
    { "id": 16, "tasks": ["9"] },
    { "id": 17, "tasks": ["10.1", "11.1", "11.4"] },
    { "id": 18, "tasks": ["10.2", "10.3", "11.2"] },
    { "id": 19, "tasks": ["11.3", "11.5"] },
    { "id": 20, "tasks": ["12.1", "12.2", "12.3"] },
    { "id": 21, "tasks": ["12.4", "12.5"] },
    { "id": 22, "tasks": ["13"] },
    { "id": 23, "tasks": ["14.1", "14.5", "14.6", "15.1"] },
    { "id": 24, "tasks": ["14.2", "15.2", "15.3"] },
    { "id": 25, "tasks": ["14.3", "14.4", "14.7", "15.4"] },
    { "id": 26, "tasks": ["16"] },
    { "id": 27, "tasks": ["17.1", "18.3"] },
    { "id": 28, "tasks": ["17.2", "18.1", "18.4"] },
    { "id": 29, "tasks": ["17.3", "18.2"] },
    { "id": 30, "tasks": ["19"] },
    { "id": 31, "tasks": ["20.1"] },
    { "id": 32, "tasks": ["20.2", "20.3", "20.4", "20.5"] },
    { "id": 33, "tasks": ["20.6"] },
    { "id": 34, "tasks": ["21"] },
    { "id": 35, "tasks": ["22.1"] },
    { "id": 36, "tasks": ["22.2", "22.3"] },
    { "id": 37, "tasks": ["23.1"] },
    { "id": 38, "tasks": ["23.2", "23.3", "23.4", "23.5"] },
    { "id": 39, "tasks": ["24"] },
    { "id": 40, "tasks": ["25.1", "25.3", "25.4"] },
    { "id": 41, "tasks": ["25.2"] },
    { "id": 42, "tasks": ["26.1"] }
  ]
}
```
